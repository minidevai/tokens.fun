/**
 * The buyer-facing price-impact warning.
 *
 * `routePlan` computes `priceImpactBps` and `executeBaseSwap` refuses above
 * MAX_PRICE_IMPACT_BPS, but nothing ever told the user. Between the ~200 bps
 * route-fee floor and that 2500 bps refusal there was no signal at all — and a
 * buy routed through a thin numeraire sits squarely in that gap (measured
 * ~730 bps for $5K through COIN, the thinnest of the three bridges).
 *
 * A refusal the user never saw coming is a worse experience than a warning, and
 * on a money surface "you will lose 12.5% of this trade" is information they are
 * entitled to before they sign, not after it reverts.
 */
export { MAX_PRICE_IMPACT_BPS } from "./routePlan";
import { MAX_PRICE_IMPACT_BPS } from "./routePlan";

export type PriceImpactLevel = "warn" | "severe" | "blocked";

export interface PriceImpactNotice {
  level: PriceImpactLevel;
  text: string;
}

/** Below this the impact is ordinary trading cost and not worth interrupting for. */
const WARN_BPS = 300;
/** A double-digit loss deserves a stronger treatment than a soft note. */
const SEVERE_BPS = 1000;

/**
 * `null` means say nothing: either the impact is unknown (the manual fallback
 * quote reports null, and inventing a number would be worse than silence) or it
 * is small enough not to warrant interrupting the user.
 */
export function priceImpactNotice(
  bps: number | null | undefined,
  /**
   * Hops in the route. A single-hop Clanker trade's shortfall is dominated by
   * the protocol's descending anti-sniper fee (80% → 5% floor), so warning on it
   * would label a deliberate protocol fee as a thin market on every coin, forever.
   */
  hopCount: number = 2,
): PriceImpactNotice | null {
  if (hopCount < 2) return null;
  if (typeof bps !== "number" || !Number.isFinite(bps) || bps < WARN_BPS) return null;

  const pct = `${(bps / 100).toFixed(2)}%`;

  // Strictly greater, matching `exceedsPriceImpactLimit` in ./routePlan.ts. At
  // exactly the cap the swap still executes, so telling the user it is refused
  // would be a lie in the direction that loses their trade.
  if (bps > MAX_PRICE_IMPACT_BPS) {
    return {
      level: "blocked",
      text: `This trade would lose about ${pct} to price impact, so it will be refused. Try a smaller amount.`,
    };
  }
  if (bps >= SEVERE_BPS) {
    return {
      level: "severe",
      text: `You will lose about ${pct} of this trade to price impact. The pool is thin — a smaller amount costs proportionally less.`,
    };
  }
  return {
    level: "warn",
    text: `Price impact is about ${pct} on this trade.`,
  };
}
