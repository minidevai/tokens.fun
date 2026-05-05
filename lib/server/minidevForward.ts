/**
 * Server-side helpers for forwarding /api/minidev/* requests to the
 * minidev-backend internal endpoints. All callers run AFTER requireAppCreator
 * has resolved a wallet + minidev projectId from the request, so the body
 * we forward is trusted (we constructed it from server state, not from the
 * client's claim of who they are).
 */

const BACKEND_URL =
  process.env.MINIDEV_INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_MINIDEV_API_URL ||
  "https://api.minidev.fun";

const INTERNAL_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

export type ForwardOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  query?: Record<string, string>;
  body?: unknown;
  /** Pass true for the export endpoint — caller streams the raw response. */
  raw?: boolean;
};

export async function forwardToMinidev(
  pathname: string,
  options: ForwardOptions = {},
): Promise<Response> {
  if (!INTERNAL_API_KEY) {
    return new Response(
      JSON.stringify({ error: "Server misconfigured: MINIDEV_INTERNAL_API_KEY missing" }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }

  const url = new URL(pathname.startsWith("/") ? pathname : `/${pathname}`, BACKEND_URL);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    url.searchParams.set(k, v);
  }

  const headers: Record<string, string> = {
    "x-internal-api-key": INTERNAL_API_KEY,
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";

  const response = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  return response;
}

/**
 * Pass-through proxy: call minidev and stream its response back to the
 * Crystals client. Used for JSON endpoints where we don't need to inspect
 * or transform the body.
 */
export async function proxyToMinidev(
  pathname: string,
  options: ForwardOptions = {},
): Promise<Response> {
  const upstream = await forwardToMinidev(pathname, options);
  // Re-emit body + status. Pass content-type and (when present) content-
  // disposition / content-length for binary downloads.
  const headers = new Headers();
  for (const h of ["content-type", "content-disposition", "content-length"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
