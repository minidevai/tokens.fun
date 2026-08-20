/**
 * ETH/USD, with a fallback.
 *
 * Lifted out of `lib/doppler-fee-revenue.ts` unchanged so the launch path can
 * use it without importing that module — which pulls in `@/db`, the Drizzle
 * schema and the revenue ledger. A deploy path has no business dragging the
 * database in to read one price, and the import cycle risk is real:
 * doppler-fee-revenue already imports `numerairePrice`.
 *
 * `doppler-fee-revenue` now re-exports this, so there is still exactly one
 * implementation and every existing caller is untouched.
 *
 * COST: both sources are free and unmetered (CoinGecko's public simple/price,
 * Coinbase's public spot), and both are fetched with `next: { revalidate: 300 }`,
 * so a burst of launches inside a 5-minute window costs one request, not one
 * per launch. There is no per-call price to state under the metered-services
 * rule in CLAUDE.md.
 */

/**
 * Returns 0 when neither source can be reached.
 *
 * Zero is deliberately not an exception: callers valuing LP fees must skip the
 * write rather than record a zeroed side, and callers pricing a launch must
 * refuse to deploy. Both are "no price", and both are handled at the call site.
 */
export async function getEthPriceUsd(): Promise<number> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      { next: { revalidate: 300 } },
    );
    if (res.ok) {
      const p = Number((await res.json())?.ethereum?.usd);
      if (p > 0) return p;
    }
  } catch {
    /* fall through to Coinbase */
  }
  try {
    const res = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot", {
      next: { revalidate: 300 },
    });
    if (res.ok) {
      const p = Number((await res.json())?.data?.amount);
      if (p > 0) return p;
    }
  } catch {
    /* give up */
  }
  return 0;
}
