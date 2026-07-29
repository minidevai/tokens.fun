/**
 * Retry a save request on *transient* failures only.
 *
 * Context: a token deploy is two steps — an irreversible on-chain mint, then a
 * POST to /api/save-deployment. If step 2 fails transiently (a network blip or a
 * 5xx), the coin is already live but our DB never records it, and the UI dead-ends
 * on the create form. Retrying the save recovers those cases so the launch can
 * route to the coin page as intended.
 *
 * A 4xx is a *deterministic* rejection (e.g. a 429 daily-limit, a 400 bad body) —
 * retrying it just fails again, so we return it immediately. The server save is
 * idempotent per (tokenAddress, deployer), so a retry after a partial success
 * resolves cleanly instead of tripping the unique constraint or re-counting the
 * daily limit.
 */
export interface SaveRetryOpts {
  /** Max *additional* attempts after the first (default 3). */
  retries?: number;
  /** Base backoff in ms, doubled each attempt (default 800). */
  backoffMs?: number;
  /** Injectable delay (defaults to setTimeout) — tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function saveWithRetry(
  save: () => Promise<Response>,
  opts: SaveRetryOpts = {},
): Promise<Response> {
  const retries = opts.retries ?? 3;
  const baseBackoff = opts.backoffMs ?? 800;
  const sleep = opts.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await save();
      // ok or any 4xx → done. Only 5xx is treated as transient.
      if (response.ok || response.status < 500) return response;
      lastError = new Error(`save failed with ${response.status}`);
      if (attempt < retries) {
        await sleep(baseBackoff * 2 ** attempt);
        continue;
      }
      return response; // exhausted retries on a 5xx — hand back the last response
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await sleep(baseBackoff * 2 ** attempt);
        continue;
      }
      throw err; // every attempt threw — surface the network error to the caller
    }
  }
  // Unreachable (the loop always returns or throws), but satisfies the type checker.
  throw lastError;
}
