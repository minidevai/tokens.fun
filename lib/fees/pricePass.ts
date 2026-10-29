import { CLANKER_FEE_CHAINS, LLAMA_CHAIN_KEY } from "./config";
import { fetchDailyPrice, type FetchLike } from "./pricing";
import type { FeeStore } from "./store";

export async function pricePass(store: FeeStore, fetchFn: FetchLike, opts: { limit?: number; retryAfterMs?: number } = {}) {
  const retryAfter = opts.retryAfterMs ?? 24 * 60 * 60 * 1000;
  // Indexed chains only: rows left on retired chains (Robinhood 4663, Arbitrum 42161) have no DefiLlama key.
  const chainIds = CLANKER_FEE_CHAINS.map((c) => c.chainId);
  const keys = (await store.listUnpricedKeys(opts.limit ?? 500, chainIds)).filter((k) => chainIds.includes(k.chainId));
  let fetched = 0, unpricedKeys = 0;
  for (const k of keys) {
    const cached = await store.getPrice(k.chainId, k.token, k.day);
    if (cached?.price != null) continue;
    if (cached && Date.now() - cached.fetchedAt.getTime() < retryAfter) { unpricedKeys++; continue; }
    let price: number | null;
    try {
      price = await fetchDailyPrice(fetchFn, LLAMA_CHAIN_KEY[k.chainId], k.token, k.day);
    } catch (err) {
      console.error(`[fees] price fetch failed ${k.chainId}:${k.token} ${k.day}:`, (err as Error).message);
      unpricedKeys++;
      continue;
    }
    fetched++;
    await store.upsertPrice(k.chainId, k.token, k.day, price, "defillama");
    if (price == null) unpricedKeys++;
  }
  return { fetched, unpricedKeys, applied: await store.applyPrices() };
}
