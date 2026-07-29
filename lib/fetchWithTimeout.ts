/**
 * fetch() with a hard timeout. A plain fetch to a hung upstream never settles, so
 * a `Promise.all` over several fetches can freeze forever (this is why the coin
 * page's Activity + Holders tabs buffered indefinitely when one data route stalled).
 * This aborts the request after `timeoutMs` so the caller always gets a resolution.
 */
export interface FetchWithTimeoutOpts extends RequestInit {
  timeoutMs?: number;
  /** Injectable fetch (tests). Defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

export async function fetchWithTimeout(
  url: string,
  opts: FetchWithTimeoutOpts = {},
): Promise<Response> {
  const { timeoutMs = 12_000, fetchImpl = fetch, ...init } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
