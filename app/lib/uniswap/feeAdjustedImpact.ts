/**
 * Price impact must measure SLIPPAGE, not the LP fee.
 *
 * `midPriceOut` is fee-free (spot price x amount in) while the Quoter's output is
 * fee-inclusive, so comparing them charged the whole LP fee to "impact". Clanker
 * launches with an anti-sniper fee that starts at 80% and decays to 5% over 120
 * seconds, so a brand-new coin reported an enormous impact and
 * `exceedsPriceImpactLimit` refused the trade outright.
 *
 * Measured on a real launch ($TEST, COIN-paired, Robinhood): the UI said 43.22%
 * and refused; true slippage at that size was 0.02%. The 43% was ~38% sniper fee
 * plus the 5% bridge-pool fee. Discounting the mid by the fees the route will
 * actually charge leaves impact measuring only depth.
 */
import { ethers } from "ethers";

/** v4 fee units: 1_000_000 == 100%. */
const FEE_DENOMINATOR = 1_000_000;

/**
 * `midOut` reduced by each hop's fee, so it is comparable with a Quoter result.
 *
 * Fees COMPOUND across hops (each is taken on that hop's input), so this is a
 * product, not a sum. A fee that is not a usable percentage — negative, NaN, or
 * >= 100%, which includes v4's dynamic-fee flag (0x800000) — is ignored rather
 * than allowed to collapse the mid to zero and make impact unmeasurable.
 */
export function feeAdjustedMidOut(
  midOutRaw: ethers.BigNumberish,
  lpFeePips: readonly number[],
): ethers.BigNumber {
  let out = ethers.BigNumber.from(midOutRaw);
  for (const fee of lpFeePips) {
    if (!Number.isFinite(fee) || fee <= 0 || fee >= FEE_DENOMINATOR) continue;
    out = out.mul(FEE_DENOMINATOR - Math.round(fee)).div(FEE_DENOMINATOR);
  }
  return out;
}

/**
 * The live LP fee packed into a v4 `slot0` word, or null if the word is not a
 * pool.
 *
 * slot0 is `lpFee(24) | protocolFee(24) | tick(24) | sqrtPriceX96(160)`. Reading
 * it costs nothing extra: the quote path already loads slot0 for `sqrtPriceX96`.
 *
 * Null rather than 0 for an unreadable word — treating "unknown" as "no fee"
 * would understate the mid and re-invent the impact this module exists to remove.
 */
export function lpFeeFromSlot0(slot0: string | null | undefined): number | null {
  if (typeof slot0 !== "string") return null;
  const body = slot0.startsWith("0x") ? slot0.slice(2) : slot0;
  if (body.length !== 64 || !/^[0-9a-fA-F]+$/.test(body)) return null;
  if (/^0+$/.test(body)) return null; // uninitialised pool
  return parseInt(body.slice(6, 12), 16);
}

/**
 * Each hop's live LP fee, in route order — or null if any is unknown.
 *
 * All-or-nothing on purpose. Substituting 0% for a fee we could not read would
 * understate the fee-adjusted mid and manufacture impact, which is the bug this
 * module exists to remove. Null flows into `priceImpactBps` as "unmeasurable",
 * and `exceedsPriceImpactLimit(null)` is false — so an unreadable pool degrades
 * to "show no impact and refuse nothing", never to a false refusal.
 */
export function routeLpFees(
  route: readonly { poolId: string }[],
  lpFeeByPoolId: Record<string, number>,
): number[] | null {
  const lower: Record<string, number> = {};
  for (const [k, v] of Object.entries(lpFeeByPoolId)) lower[k.toLowerCase()] = v;

  const fees: number[] = [];
  for (const hop of route) {
    const fee = lower[hop.poolId?.toLowerCase()];
    if (typeof fee !== "number" || !Number.isFinite(fee)) return null;
    fees.push(fee);
  }
  return fees;
}
