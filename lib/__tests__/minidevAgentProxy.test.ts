import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

/**
 * Behavioral tests for the tokens.fun → backend agent-API proxy helper.
 * No DB needed: we mock global fetch and assert request forwarding + response
 * relaying across every branch (auth pass-through, query/body forwarding,
 * status/Retry-After relay, non-JSON + no-body + failure normalization, and
 * fail-closed when the backend URL is unset).
 */

const BACKEND = "https://backend.test";

function mkFetch() {
  const fn = vi.fn();
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** Suppress (and capture) the helper's server-side error logging. */
let errSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("MINIDEV_INTERNAL_API_URL", BACKEND);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("proxyAgentApi — forwarding", () => {
  it("forwards method, path, and the caller's Authorization header unchanged", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps/abc", {
      method: "GET",
      headers: { authorization: "Bearer mk_secret123" },
    });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps/abc");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/api/v1/agent/apps/abc`);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer mk_secret123");
  });

  it("NEVER injects an internal API key (even when INTERNAL_API_KEY is set in env) and sends no body on GET", async () => {
    // Production has INTERNAL_API_KEY set (other proxies use it). This surface must not.
    vi.stubEnv("INTERNAL_API_KEY", "super-secret-internal");
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));

    const req = new NextRequest("https://tokens.fun/api/v1/apps/credits", { method: "GET" });
    await proxyAgentApi(req, "/api/v1/apps/credits");

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Record<string, string>;
    expect(headers["x-internal-api-key"]).toBeUndefined();
    expect(headers["X-Internal-Api-Key"]).toBeUndefined();
    // No header should carry the internal secret under ANY name.
    expect(Object.values(headers)).not.toContain("super-secret-internal");
    expect(init.body).toBeUndefined();
  });

  it("does not set an Authorization header when the caller sends none", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));

    const req = new NextRequest("https://tokens.fun/api/v1/apps/credits", { method: "GET" });
    await proxyAgentApi(req, "/api/v1/apps/credits");

    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it("forwards the incoming query string (limit/offset)", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ projects: [] }), { status: 200 }));

    const req = new NextRequest("https://tokens.fun/api/v1/apps/projects?limit=5&offset=10", {
      method: "GET",
    });
    await proxyAgentApi(req, "/api/v1/apps/projects");

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/api/v1/apps/projects?limit=5&offset=10`);
  });

  it("forwards a JSON body and Content-Type on POST", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ jobId: "j1" }), { status: 202 }));

    const payload = { prompt: "build me a thing", targetChain: "base" };
    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps", {
      method: "POST",
      headers: { authorization: "Bearer mk_x", "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps");

    expect(res.status).toBe(202);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual(payload);
  });
});

describe("proxyAgentApi — response relaying", () => {
  it("relays upstream non-2xx status and JSON body verbatim (e.g. 401)", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    );

    const req = new NextRequest("https://tokens.fun/api/v1/apps/credits", { method: "GET" });
    const res = await proxyAgentApi(req, "/api/v1/apps/credits");

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("forwards Retry-After on a normal response", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "rate limited" }), {
        status: 429,
        headers: { "retry-after": "30" },
      }),
    );

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps/x/deploy", { method: "POST" });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps/x/deploy");

    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
  });

  it("handles no-body statuses (204) without throwing", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps/x", { method: "GET" });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps/x");

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  it("normalizes a non-JSON upstream body to a clean 502 and keeps Retry-After", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(
      new Response("<html>502 Bad Gateway</html>", {
        status: 502,
        headers: { "content-type": "text/html", "retry-after": "5" },
      }),
    );

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps", { method: "POST" });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps");

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe("Bad gateway");
    // Exact fixed message — proves the raw upstream body is NOT echoed back.
    expect(body.message).toBe("Upstream returned a non-JSON response (HTTP 502)");
    expect(body.message).not.toContain("<html>");
    expect(body.message).not.toContain("Bad Gateway"); // upstream body text not leaked
    expect(res.headers.get("Retry-After")).toBe("5");
  });

  it("treats an empty 200 body as {}", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockResolvedValue(new Response("", { status: 200 }));

    const req = new NextRequest("https://tokens.fun/api/v1/agent", { method: "GET" });
    const res = await proxyAgentApi(req, "/api/v1/agent");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
  });
});

describe("proxyAgentApi — failure modes", () => {
  it("fails closed with 502 when MINIDEV_INTERNAL_API_URL is unset (no fetch)", async () => {
    vi.stubEnv("MINIDEV_INTERNAL_API_URL", "");
    const fetchMock = mkFetch();

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps", { method: "POST" });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps");

    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Bad gateway");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps an aborted/timed-out upstream to a clean 502 timeout message", async () => {
    const fetchMock = mkFetch();
    const abort = new Error("aborted");
    abort.name = "AbortError";
    fetchMock.mockRejectedValue(abort);

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps/x", { method: "GET" });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps/x");

    expect(res.status).toBe(502);
    expect((await res.json()).message).toMatch(/timed out/i);
  });

  it("does NOT leak backend host/IP detail when the upstream fetch throws", async () => {
    const fetchMock = mkFetch();
    fetchMock.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:3001"));

    const req = new NextRequest("https://tokens.fun/api/v1/agent/apps/x", { method: "GET" });
    const res = await proxyAgentApi(req, "/api/v1/agent/apps/x");

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.message).toBe("Upstream unreachable");
    expect(body.message).not.toContain("10.0.0.5");
    // The detailed cause is logged server-side, not returned.
    expect(errSpy).toHaveBeenCalled();
  });
});
