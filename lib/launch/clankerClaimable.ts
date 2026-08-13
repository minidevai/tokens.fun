/**
 * What a Clanker recipient can claim, per numeraire.
 *
 * Clanker's FeeLocker is keyed `feesToClaim[recipient][feeToken]` and aggregates
 * across every pool — there is no per-pool claim. The fee-conversion locker
 * converts a pool's fees into that pool's PAIRED token, so a recipient who has
 * both a WETH-paired and an NVDA-paired coin holds two independent buckets.
 *
 * The admin card used to read the WETH bucket alone. That is fine while every
 * coin is WETH-paired and silently wrong the moment one is not: an NVDA-paired
 * coin's fees accrue in a bucket the UI never reads, so the balance shows zero
 * and the claim button stays disabled — the money is reachable on-chain but not
 * from the product.
 *
 * These helpers are pure so the decision about which buckets to read, and what
 * the creator is told they can claim, is under test rather than living inside a
 * React hook that this repo's vitest setup (node env, no jsdom) cannot render.
 */
import { getNumeraire, defaultNumeraire, type Numeraire } from "./numeraires";

export interface ClaimableBalance {
  numeraire: Numeraire;
  /** Raw on-chain amount, in the numeraire's own decimals. */
  raw: bigint;
}

/**
 * The locker buckets worth reading for a coin paired against `pairedToken`.
 *
 * Deliberately minimal — the chain's WETH plus the coin's own numeraire. Each
 * entry costs one metered `eth_call` PER RECIPIENT per refresh, so reading the
 * whole allow-list would multiply RPC spend on an interactive page for buckets
 * that are almost always empty. A WETH-paired coin returns exactly one entry, so
 * today's fleet sees no additional calls at all.
 *
 * An un-allow-listed `pairedToken` is ignored rather than read: the column is
 * client-supplied on legacy rows, and spending a call on an attacker-chosen
 * address is both pointless and a (small) griefing vector.
 */
export function claimFeeTokensFor(chainId: number, pairedToken: unknown): string[] {
  const weth = defaultNumeraire(chainId).address;
  const paired = getNumeraire(chainId, pairedToken);
  if (!paired || paired.address === weth) return [weth];
  return [weth, paired.address];
}

/**
 * Zip the fee tokens read against the amounts returned, dropping empty buckets
 * so the card renders only what actually exists.
 */
export function buildClaimableBalances(
  chainId: number,
  feeTokens: readonly string[],
  amounts: readonly bigint[],
): ClaimableBalance[] {
  const out: ClaimableBalance[] = [];
  feeTokens.forEach((address, i) => {
    const numeraire = getNumeraire(chainId, address);
    const raw = amounts[i] ?? BigInt(0);
    if (!numeraire || raw === BigInt(0)) return;
    out.push({ numeraire, raw });
  });
  return out;
}

/** Scale a raw amount by its own decimals. Display only — precision loss is fine. */
function toUnits(raw: bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

/**
 * Human-readable claimable total, e.g. `0.050000 WETH + 12.500000 NVDA`.
 *
 * WETH keeps the 6dp the existing card used. A numeraire priced far from ETH trades at
 * ~$0.0000013, so balances run to millions of whole units — those are grouped and
 * never rendered in scientific notation, which reads as a bug to a creator.
 */
export function formatClaimable(balances: readonly ClaimableBalance[]): string {
  if (balances.length === 0) return "—";
  return balances
    .map(({ numeraire, raw }) => {
      const units = toUnits(raw, numeraire.decimals);
      const text =
        units >= 1000
          ? units.toLocaleString("en-US", { maximumFractionDigits: 0 })
          : units.toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 6 });
      return `${text} ${numeraire.symbol}`;
    })
    .join(" + ");
}

/** True when there is nothing to claim in ANY numeraire — the claim button's gate. */
export function totalClaimableIsZero(balances: readonly ClaimableBalance[]): boolean {
  return balances.every((b) => b.raw === BigInt(0));
}
