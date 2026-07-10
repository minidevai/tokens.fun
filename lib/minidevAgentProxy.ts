import { NextRequest, NextResponse } from "next/server";

/**
 * tokens.fun → minidev-backend pass-through for the public agent/apps API.
 *
 * tokens.fun is the single public entry point autonomous agents (via the
 * minidev-mcp server) call. These routes are deliberately dumb pipes: they
 * forward the caller's `Authorization: Bearer mk_…` header to minidev-backend
 * unchanged and relay the response verbatim. No auth, credit, ownership, or
 * credential-manifest decision is made here — all of that is enforced
 * server-side in minidev-backend (financial-product rule: never trust the
 * client; verify server-side).
 *
 * Base URL is MINIDEV_INTERNAL_API_URL — the same var the existing
 * build-status / go-live proxies use to reach the backend — so there is one
 * backend address to configure. If it is unset we fail closed (502) rather than
 * route autonomous-agent traffic to an unintended host. Read at call-time (not
 * module load) so it always reflects current env.
 */
const UPSTREAM_TIMEOUT_MS = 60_000;

// Statuses that must NOT carry a response body (RFC 9110). NextResponse.json()
// throws on these, so relay them as an empty-body response.
const NO_BODY_STATUSES = new Set([204, 205, 304]);

/** Clean 502 for the agent. Never leaks backend host/IP/port/TLS detail. */
function badGateway(message: string, retryAfter?: string | null): NextResponse {
  const res = NextResponse.json({ error: "Bad gateway", message }, { status: 502 });
  if (retryAfter) res.headers.set("Retry-After", retryAfter);
  return res;
}

/**
 * Forward `request` to `${BACKEND_URL}${backendPath}` (plus the incoming query
 * string), preserving the caller's bearer auth, and relay the upstream
 * status + JSON body + Retry-After. Detailed upstream failures are logged
 * server-side; agents only ever receive a clean JSON error.
 */
export async function proxyAgentApi(
  request: NextRequest,
  backendPath: string,
): Promise<NextResponse> {
  const method = request.method;

  // Fail closed: never route agent traffic to an unintended/default backend.
  const backendUrl = process.env.MINIDEV_INTERNAL_API_URL;
  if (!backendUrl) {
    console.error(
      `[agent-proxy] MINIDEV_INTERNAL_API_URL is not set — refusing to proxy ${method} ${backendPath}`,
    );
    return badGateway("Backend is not configured");
  }

  const search = new URL(request.url).search; // "" or "?limit=…&offset=…"
  const url = `${backendUrl}${backendPath}${search}`;

  const headers: HeadersInit = { Accept: "application/json" };
  // Forward ONLY the caller's bearer key — the mk_ key identifies the agent's
  // wallet server-side. Never inject the internal API key on this surface.
  const auth = request.headers.get("authorization");
  if (auth) headers["Authorization"] = auth;

  let body: string | undefined;
  if (method === "POST" || method === "PATCH" || method === "PUT") {
    const raw = await request.text();
    if (raw) {
      headers["Content-Type"] = "application/json";
      body = raw;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method,
      headers,
      body,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    // Log the real cause server-side; never leak backend topology to agents.
    const e = err as Error;
    console.error(
      `[agent-proxy] ${method} ${backendPath} → upstream fetch failed: ${e.name}: ${e.message}`,
    );
    return badGateway(e.name === "AbortError" ? "Upstream request timed out" : "Upstream unreachable");
  } finally {
    clearTimeout(timer);
  }

  // Relay backoff hints (e.g. 429 from go-live / Supabase throttle) on every
  // path so agents wait the right amount before retrying.
  const retryAfter = upstream.headers.get("retry-after");

  // No-body statuses can't carry a JSON body — relay status + Retry-After only.
  if (NO_BODY_STATUSES.has(upstream.status)) {
    const res = new NextResponse(null, { status: upstream.status });
    if (retryAfter) res.headers.set("Retry-After", retryAfter);
    return res;
  }

  let text: string;
  try {
    text = await upstream.text();
  } catch (err) {
    const e = err as Error;
    console.error(`[agent-proxy] ${method} ${backendPath} → reading upstream body failed: ${e.message}`);
    return badGateway("Upstream response could not be read", retryAfter);
  }

  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      // Backend (or an edge gateway) returned non-JSON — don't relay HTML/error
      // pages to agents; normalize to a clean 502 but keep the backoff hint.
      console.error(
        `[agent-proxy] ${method} ${backendPath} → non-JSON upstream (HTTP ${upstream.status})`,
      );
      return badGateway(`Upstream returned a non-JSON response (HTTP ${upstream.status})`, retryAfter);
    }
  }

  const response = NextResponse.json(data, { status: upstream.status });
  if (retryAfter) response.headers.set("Retry-After", retryAfter);
  return response;
}
