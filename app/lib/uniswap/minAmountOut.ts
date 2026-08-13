/**
 * The slippage floor for a swap — anchored to what the USER APPROVED.
 *
 * `executeBaseSwap` re-quotes internally right before building the transaction.
 * Deriving the floor from that fresh quote means the user's approval is never
 * enforced: however far the price moved between the number the UI displayed and
 * the moment of signing, the trade still fills. It does not revert — it fills
 * worse, silently, which is the failure mode a slippage floor exists to prevent.
 *
 * Measured against a bridged route, the gap ran to double digits at size: a
 * trade through the thinnest allow-listed bridge (COIN, ~$68K of active-tick
 * depth) loses ~7% at $5K and ~15% at $10K before this floor bites. Bridged
 * numeraires are where it hurts most, which is why it was fixed alongside the
 * numeraire work even though the bug predates it.
 *
 * Anchoring to the approved amount gives the correct behaviour in both
 * directions: an adverse move past the tolerance makes the transaction revert
 * (the user re-quotes and decides again), while a favourable move still fills
 * and simply pays out more than promised.
 */
import { ethers } from "ethers";

export interface MinAmountOutParams {
  /** The quote fetched immediately before signing. */
  freshQuoteRaw: ethers.BigNumberish;
  /**
   * Raw output amount the user was actually shown and approved. Omitted by
   * legacy callers, in which case the fresh quote is used — the pre-existing,
   * unsafe behaviour, kept only so those callers do not break.
   */
  userApprovedRaw?: string | null;
  /** Tolerance in basis points, 0..10000. */
  slippageBps: number;
}

/** Whether a caller-supplied approved amount is usable as the floor's basis. */
function parseApproved(value: string | null | undefined): ethers.BigNumber | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null; // rejects "", "-5", "not-a-number", decimals
  const parsed = ethers.BigNumber.from(trimmed);
  return parsed.gt(0) ? parsed : null;
}

export function computeMinAmountOut({
  freshQuoteRaw,
  userApprovedRaw,
  slippageBps,
}: MinAmountOutParams): ethers.BigNumber {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 10000) {
    // Outside this range the arithmetic below silently inverts the floor, which
    // would disable slippage protection entirely rather than fail loudly.
    throw new Error(`slippageBps must be an integer in 0..10000, got ${slippageBps}`);
  }

  // The approved amount is the basis whenever we have one. Falling back to the
  // fresh quote is the unsafe path and exists only for callers not yet updated.
  const basis = parseApproved(userApprovedRaw) ?? ethers.BigNumber.from(freshQuoteRaw);

  return basis.mul(10000 - slippageBps).div(10000);
}
