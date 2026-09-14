/**
 * Group the Clanker fee-collection fleet by chain.
 *
 * The cron used to run every active token through Base's numeraire table —
 * `planClankerClaims(tokens, 8453)` and `resolveClankerFeeToken(8453, …)` — even
 * though `deployed_tokens.chain_id` was right there. A Robinhood COIN-paired
 * launch resolves to nothing on 8453, so it was counted `harvestFailed` and its
 * `collectRewards(token)` never ran.
 *
 * On Robinhood that call is the only path. Coins on Clanker's OLD locker
 * (0x290F73…) have fees swept into the FeeLocker automatically mid-swap; every
 * coin we deploy now uses the NEW locker (0xE4910b09…) whose in-swap path is a
 * no-op — measured on-chain at 17,927 gas with no transfer, against 951,834 gas
 * and a real four-position sweep when `collectRewards` is called directly.
 *
 * Note this was never numeraire-specific: WETH-paired Robinhood coins were
 * stranded identically.
 */
import { getNumeraire, type Numeraire } from "./numeraires";
import {
  numeraireRawToWeiEquivalent,
  type NumeraireEthPrice,
} from "./numerairePrice";
import { getChain } from "@/lib/chains/registry";
import {
  planClankerClaims,
  type ClankerClaimTarget,
  type ClankerFeeSourceToken,
} from "./clankerFees";

/** Default for legacy rows written before `chain_id` existed. */
export const DEFAULT_CHAIN_ID = 8453;

export interface ChainFeeWork<T extends ClankerFeeSourceToken = ClankerFeeSourceToken> {
  chainId: number;
  /** The caller's own rows, unchanged — harvest gating needs their extra fields. */
  tokens: T[];
  targets: ClankerClaimTarget[];
  unknownPairs: string[];
}

export type ChainScopedToken = ClankerFeeSourceToken & { chainId?: number | null };

/**
 * One work item per chain that actually has tokens, each carrying its own claim
 * plan resolved against ITS chain's numeraires.
 *
 * Chains with no tokens are omitted rather than emitted empty, so a caller can
 * skip building an RPC client (and paying for it) for a chain with no work.
 */
export function planFeeCollectionByChain<T extends ChainScopedToken>(
  tokens: T[],
): ChainFeeWork<T>[] {
  const byChain = new Map<number, T[]>();
  for (const t of tokens) {
    const chainId = typeof t.chainId === "number" ? t.chainId : DEFAULT_CHAIN_ID;
    const list = byChain.get(chainId) ?? [];
    list.push(t);
    byChain.set(chainId, list);
  }

  const work: ChainFeeWork<T>[] = [];
  for (const [chainId, chainTokens] of byChain) {
    const { targets, unknownPairs } = planClankerClaims(chainTokens, chainId);
    work.push({ chainId, tokens: chainTokens, targets, unknownPairs });
  }
  return work;
}

/**
 * Whether a token's paired token resolves on its OWN chain.
 *
 * The harvest loop needs this per token: resolving against the wrong chain is
 * what silently skipped the whole Robinhood fleet.
 */
export function feeTokenResolves(token: ChainScopedToken): boolean {
  const chainId = typeof token.chainId === "number" ? token.chainId : DEFAULT_CHAIN_ID;
  if (token.pairedToken == null || String(token.pairedToken).trim() === "") return true;
  return getNumeraire(chainId, token.pairedToken) != null;
}

// ── Locker resolution across Clanker's on-chain migration ────────────────────

/**
 * Robinhood's pre-migration LpLocker. Clanker disabled it on the factory at block
 * 31083629 (new deploys revert `LockerNotEnabled()`), but every coin launched
 * before then still holds its positions there — and `collectRewards` REVERTS when
 * aimed at the wrong locker, in both directions. Verified on-chain.
 *
 * Kept out of `getChain().clankerLocker` on purpose: that field is the DEPLOY
 * target and must keep pointing at the current locker.
 */
export const CLANKER_LOCKER_ROBINHOOD_LEGACY =
  "0x290F735F63824BB5836cDe24a35F5103A5B5Bc99" as const;

/**
 * Base's pre-migration LpLocker. clanker-sdk 4.2.19 (PR #97) moved Base's deploy
 * target to 0xffA37784… (now `getChain(8453).clankerLocker`), but every coin
 * launched before that bump — SENTRA/JIG/TERM/PRO/QUT and the rest of the August
 * fleet — still holds its reward positions here. `collectRewards`/`tokenRewards`
 * only answer for the locker that actually holds the token, so this stays a
 * read/claim fallback. Verified on-chain: post-bump coins resolve on the new
 * locker with 0 positions on this one, and vice-versa.
 */
export const CLANKER_LOCKER_BASE_LEGACY =
  "0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496" as const;

const LEGACY_LOCKERS: Record<number, readonly string[]> = {
  4663: [CLANKER_LOCKER_ROBINHOOD_LEGACY],
  8453: [CLANKER_LOCKER_BASE_LEGACY],
};

/**
 * Lockers to try for a token on `chainId`, current first.
 *
 * Base and Robinhood each went through one Clanker locker migration we have
 * on-chain evidence for, so both carry exactly one legacy fallback. Arbitrum
 * stays single-locker rather than gaining a speculative fallback that would spend
 * a metered `eth_call` per token per run for nothing.
 */
export function lockerCandidates(chainId: number): string[] {
  return [getChain(chainId).clankerLocker, ...(LEGACY_LOCKERS[chainId] ?? [])];
}

/**
 * The locker that will actually accept `collectRewards(token)`, or null.
 *
 * `simulate` should `eth_call` the collection and resolve true only if it does
 * not revert. Returning null is the safe outcome: harvesting through a locker
 * that does not hold the positions reverts, so a guess would burn gas on every
 * cron run forever.
 *
 * Short-circuits on the first success — each probe is a metered call, and the
 * current locker is correct for everything launched after the migration.
 */
export async function pickLocker(
  chainId: number,
  token: string,
  simulate: (locker: string, token: string) => Promise<boolean>,
): Promise<string | null> {
  for (const locker of lockerCandidates(chainId)) {
    let ok = false;
    try {
      ok = await simulate(locker, token);
    } catch {
      ok = false;
    }
    if (ok) return locker;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*                     Crediting a harvest to the ledger                       */
/* -------------------------------------------------------------------------- */

/**
 * How much a harvest is worth to `deployed_tokens.lifetime_fees_weth`, or null
 * when it must not be written at all.
 *
 * THE BUG THIS EXISTS TO FIX
 * --------------------------
 * That column is WETH-DENOMINATED wei, not a WETH-token balance. The cron could
 * therefore never add a non-WETH harvest to it directly — raw NVDA, or raw
 * 6-decimal USDG, into a wei column is a silent units bug — so it dropped them
 * and merely incremented `harvestedNonWethUnattributed`, a counter that ends up
 * in a log line and nowhere else.
 *
 * The consequence: any coin not paired against WETH reported $0 lifetime revenue
 * forever, silently. That was survivable while the only non-WETH pairings were
 * three thin tokenized equities. USDG is the deepest asset on Robinhood Chain
 * and is positioned to become its default pairing, so it stops being survivable.
 *
 * Converting to the ETH equivalent is precisely what the column already means,
 * so this needs no schema change and no backfill.
 *
 * FAILS CLOSED, AND THE DIRECTION MATTERS
 * ---------------------------------------
 * Returning null (skip the write) is not the same as returning 0. A written 0
 * is indistinguishable from "this coin earned nothing", which is the exact
 * failure being fixed. So an unpriceable numeraire, an un-allow-listed fee
 * token, or a throwing price source all leave the ledger untouched and stay
 * counted as unattributed — visible, and correctable on the next run.
 *
 * `priceNumeraire` is injected so this is testable without a chain, and so the
 * caller controls which pricing entry point is used. Pass the peg-enforcing one
 * (`priceNumeraireChecked`): this value becomes money in a ledger.
 */
export async function creditForHarvest(params: {
  chainId: number;
  /** The FeeLocker bucket the harvest landed in. */
  feeToken: string;
  /** That chain's WETH, lower-cased. */
  chainWethLc: string;
  realizedRaw: bigint;
  priceNumeraire: (numeraire: Numeraire) => Promise<NumeraireEthPrice | null>;
}): Promise<bigint | null> {
  const { chainId, feeToken, chainWethLc, realizedRaw, priceNumeraire } = params;

  // Nothing harvested: zero is exactly right, and costs no price lookup.
  if (realizedRaw === BigInt(0)) return BigInt(0);

  // WETH is already the column's unit. Unchanged from the pre-existing path, and
  // deliberately short-circuited before any pricing so the dominant case adds no
  // calls and no new failure mode.
  if (feeToken.toLowerCase() === chainWethLc.toLowerCase()) return realizedRaw;

  const numeraire = getNumeraire(chainId, feeToken);
  // An un-allow-listed bucket means we do not know its decimals OR its value.
  // Guessing either is how a 10^12 error reaches a money column.
  if (!numeraire) return null;

  let priced: NumeraireEthPrice | null;
  try {
    priced = await priceNumeraire(numeraire);
  } catch {
    // A transient RPC or feed failure must not take the whole cron down, and
    // must not credit an unpriced harvest either.
    return null;
  }

  return numeraireRawToWeiEquivalent(realizedRaw, numeraire.decimals, priced?.ethPerUnit ?? null);
}
