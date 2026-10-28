/**
 * Clanker fee claiming + accounting.
 *
 * CRITICAL model (verified against ClankerFeeLocker + ClankerLpLockerFeeConversion
 * source, the SDK CLI docs, AND on-chain events on Base):
 *
 *  - The FeeConversion locker collects a token's LP fees via `collectRewards(token)`,
 *    converts each "Paired" recipient's share into **the token's PAIRED token — the
 *    numeraire the pool was launched against — not necessarily WETH**, and calls
 *    `feeLocker.storeFees(recipient, <paired token>, amount)`.
 *  - The FeeLocker is keyed `feesToClaim[recipient][feeToken]` — AGGREGATED across
 *    every pool that shares that fee token. There is NO per-pool claim.
 *    `claim(recipient, feeToken)` drains that recipient's entire balance of that ONE
 *    token across all their pools; a different fee token is a different bucket and
 *    needs its own claim.
 *  - Therefore CLAIMING is per (recipient, fee token), not per-token-launched.
 *    Passing the clanker token itself as the fee token reads/claims an empty bucket
 *    — that was the original P0. Assuming the fee token is always WETH is the
 *    second P0 this module now fixes.
 *
 * ON-CHAIN EVIDENCE (Base, 2026-08): `FeesSwapped` events from the fee-conversion
 * locker 0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496 carry
 * `swappedToken = 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913` (USDC) for live
 * tokens (PLINKS, No.5, PEEL, VLADDRACULA), and the FeeLocker
 * 0xF3622742b1E446D92e45E22923Ef11C2fcD55D68 holds ~2,363 USDC alongside ~405 WETH.
 * Fees really are stored under a non-WETH key. The non-WETH numeraires are the
 * Robinhood equities NVDA/TSLA/COIN (see `lib/launch/numeraires.ts`); an
 * NVDA-paired launch accrues under `feesToClaim[recipient][NVDA]`, which a
 * WETH-only reader can neither see nor
 * claim — the fees would strand silently.
 *
 * Every function here therefore takes the fee token as a parameter. The
 * `…Weth`-suffixed wrappers are kept for existing WETH-only callers and are exactly
 * `…Fees(…, chain.weth)`.
 *
 * ACCOUNTING is captured per-token at harvest time from the `collectRewards` tx
 * (ClaimedRewards + FeesSwapped events), so per-token revenue stays attributable
 * without touching the aggregate locker balance. That parse is also numeraire-aware:
 * both the Uniswap v4 currency ordering AND the swap-target filter key off the
 * token's actual paired token.
 */
import {
  parseAbiItem,
  decodeEventLog,
  encodeFunctionData,
  getAddress,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { getChain } from "@/lib/chains/registry";
import { listNumeraires, defaultNumeraire, getNumeraire } from "@/lib/launch/numeraires";

/** Multicall3 — same canonical address on every chain, incl. Base. */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as Address;
const multicall3Abi = [
  {
    type: "function",
    name: "aggregate3",
    stateMutability: "payable",
    inputs: [
      {
        name: "calls",
        type: "tuple[]",
        components: [
          { name: "target", type: "address" },
          { name: "allowFailure", type: "bool" },
          { name: "callData", type: "bytes" },
        ],
      },
    ],
    outputs: [
      {
        name: "returnData",
        type: "tuple[]",
        components: [
          { name: "success", type: "bool" },
          { name: "returnData", type: "bytes" },
        ],
      },
    ],
  },
] as const;

/** Verified Clanker v4 Base (8453) addresses (== SDK ClankerDeployments[8453].clanker_v4.related). */
export const CLANKER_BASE = {
  factory: "0xE85A59c628F7d27878ACeB4bf3b35733630083a9" as Address,
  feeLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68" as Address,
  lpLockerFeeConversion: "0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496" as Address,
  vault: "0x8E845EAd15737bF71904A30BdDD3aEE76d6ADF6C" as Address,
  dynamicHookV2: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc" as Address,
  weth: "0x4200000000000000000000000000000000000006" as Address,
} as const;


export interface ClankerFeeClients {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any;
}

// ── FeeLocker: claim/read a (recipient, fee token) bucket, aggregated across pools ──

const feeLockerAbi = [
  {
    type: "function",
    name: "availableFees",
    stateMutability: "view",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [],
  },
] as const;

/**
 * Every fee token a recipient can plausibly have accrued on `chainId`: the chain's
 * allow-listed numeraires, WETH first (the dominant bucket, so it lands even if a
 * batch is later truncated for gas).
 *
 * This is derived from the numeraire allow-list rather than hardcoded because the
 * fee token is exactly the token a launch was paired against. Note it is the set we
 * LAUNCH against — a recipient could in principle also hold a bucket from a pool we
 * did not create (Clanker converts to whatever that pool's paired token is), which
 * is why every claim helper still accepts explicit fee tokens.
 */
export function clankerFeeTokens(chainId: number = 8453): Address[] {
  const listed = listNumeraires(chainId).map((n) => n.address as Address);
  if (listed.length === 0) return [getChain(chainId).weth];
  const wethLc = defaultNumeraire(chainId).address.toLowerCase();
  return [
    ...listed.filter((a) => a.toLowerCase() === wethLc),
    ...listed.filter((a) => a.toLowerCase() !== wethLc),
  ];
}

/**
 * The FeeLocker bucket a token's fees land in, from the `paired_token` we recorded
 * for it — i.e. the fee token to pass to the functions below.
 *
 *  - missing/empty (rows written before the column existed, whose DB default is the
 *    chain's WETH) → that chain's WETH, which is what they are by construction;
 *  - an allow-listed numeraire → that numeraire, checksummed;
 *  - anything else → `null`.
 *
 * `null` is deliberate and must not be collapsed to WETH by the caller. Clanker
 * converts to whatever a pool was paired against, so an unrecognised value means we
 * genuinely do not know which bucket the money is in; reading the WETH bucket
 * instead would report 0 and look like "no fees" rather than "unknown pair".
 */
export function resolveClankerFeeToken(chainId: number, pairedToken: unknown): Address | null {
  if (pairedToken == null || (typeof pairedToken === "string" && pairedToken.trim() === "")) {
    return getAddress(getChain(chainId).weth);
  }
  const entry = getNumeraire(chainId, pairedToken);
  return entry ? (getAddress(entry.address) as Address) : null;
}

/** The fields a claim plan needs off a `deployed_tokens` row. */
export interface ClankerFeeSourceToken {
  tokenAddress: string;
  /** `deployed_tokens.paired_token` — the numeraire this launch was paired against. */
  pairedToken?: string | null;
  /** `deployed_tokens.reward_recipients` — untyped JSON, so it is validated here. */
  rewardRecipients?: unknown;
}

/** One FeeLocker bucket to drain: `claim(recipient, feeToken)`. */
export interface ClankerClaimTarget {
  recipient: Address;
  feeToken: Address;
}

/**
 * The complete set of FeeLocker buckets a fleet of tokens can hold money in.
 *
 * The locker aggregates per (recipient, fee token) across every pool and has no
 * per-pool claim, so the claim set is exactly the DISTINCT (recipient, paired
 * token) pairs the fleet implies — one claim each, no more, no fewer. A recipient
 * paid by both a WETH-paired and an NVDA-paired launch needs both; claiming only
 * WETH strands the NVDA silently.
 *
 * Targets come back WETH-first (the dominant bucket lands even if a caller
 * truncates for gas or a time budget). Tokens whose `pairedToken` is not
 * allow-listed are NOT guessed at — their token addresses come back in
 * `unknownPairs` so the caller can alert instead of quietly claiming nothing.
 */
export function planClankerClaims(
  tokens: ClankerFeeSourceToken[],
  chainId: number = 8453,
): { targets: ClankerClaimTarget[]; unknownPairs: string[] } {
  const byFeeToken = new Map<string, Set<string>>(); // feeToken(lc) -> recipients(lc)
  const unknownPairs: string[] = [];

  for (const t of tokens) {
    const feeToken = resolveClankerFeeToken(chainId, t.pairedToken);
    if (!feeToken) {
      unknownPairs.push(t.tokenAddress.toLowerCase());
      continue;
    }
    const entries = Array.isArray(t.rewardRecipients) ? t.rewardRecipients : [];
    for (const e of entries) {
      const raw = (e as { recipient?: unknown } | null)?.recipient;
      if (typeof raw !== "string" || !/^0[xX][0-9a-fA-F]{40}$/.test(raw.trim())) continue;
      const set = byFeeToken.get(feeToken.toLowerCase()) ?? new Set<string>();
      set.add(raw.trim().toLowerCase());
      byFeeToken.set(feeToken.toLowerCase(), set);
    }
  }

  // Emit in the canonical fee-token order (WETH first), then any bucket that order
  // does not mention, so nothing collected above can be dropped on the floor.
  const ordered = clankerFeeTokens(chainId).map((a) => a.toLowerCase());
  const rest = [...byFeeToken.keys()].filter((k) => !ordered.includes(k));
  const targets: ClankerClaimTarget[] = [];
  for (const feeTokenLc of [...ordered, ...rest]) {
    for (const recipientLc of byFeeToken.get(feeTokenLc) ?? []) {
      targets.push({ recipient: getAddress(recipientLc), feeToken: getAddress(feeTokenLc) });
    }
  }
  return { targets, unknownPairs };
}

/**
 * A recipient's claimable balance of ONE fee token (raw units of that token),
 * aggregated across every Clanker pool that pays out in it.
 *
 * `feeToken` must be the pool's PAIRED token, not the launched token — see the
 * module header. Amounts are raw: an NVDA balance is 18-decimal NVDA, not wei of
 * anything, and must be converted with that numeraire's `decimals`.
 */
export async function availableClankerFees(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  recipient: Address,
  feeToken: Address,
  chainId: number = 8453,
): Promise<bigint> {
  return publicClient.readContract({
    address: getChain(chainId).feeLocker,
    abi: feeLockerAbi,
    functionName: "availableFees",
    args: [getAddress(recipient), getAddress(feeToken)],
  }) as Promise<bigint>;
}

/**
 * @deprecated WETH-only shorthand for `availableClankerFees`. Reads ONLY the WETH
 * bucket, so it silently reports 0 for a recipient whose fees accrued in another
 * numeraire. Prefer `availableClankerFees` with the token's paired token.
 */
export async function availableClankerWeth(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  recipient: Address,
  chainId: number = 8453,
): Promise<bigint> {
  return availableClankerFees(publicClient, recipient, getChain(chainId).weth, chainId);
}

/**
 * Withdraw a recipient's accrued balance of ONE fee token (permissionless — funds
 * always go to the recorded recipient, never the signer). Drains that recipient's
 * full balance of `feeToken` across all their Clanker pools. Returns the tx hash.
 */
export async function claimClankerFees(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  recipient: Address,
  feeToken: Address,
  chainId: number = 8453,
): Promise<Hex> {
  return walletClient.writeContract({
    address: getChain(chainId).feeLocker,
    abi: feeLockerAbi,
    functionName: "claim",
    args: [getAddress(recipient), getAddress(feeToken)],
  });
}

/**
 * @deprecated WETH-only shorthand for `claimClankerFees`. Leaves any non-WETH
 * bucket unclaimed. Prefer `claimClankerFees` / `claimAllClankerRecipients`.
 */
export async function claimClankerWeth(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  recipient: Address,
  chainId: number = 8453,
): Promise<Hex> {
  return claimClankerFees(walletClient, recipient, getChain(chainId).weth, chainId);
}

/**
 * Claim MANY (recipient × fee token) buckets in one tx via Multicall3. Each
 * `claim(recipient, feeToken)` is permissionless and pays the recipient (never
 * msg.sender), so batching lets a single caller push every beneficiary's fees to
 * their own wallet in one signature.
 *
 * The locker aggregates per (recipient, token) across ALL pools and offers no
 * per-pool claim, so one call per pair is both necessary and sufficient — a
 * recipient who earned in WETH from one launch and NVDA from another needs both.
 *
 * `feeTokens` defaults to `[chain WETH]`, which is byte-for-byte the previous
 * behaviour. Pass `clankerFeeTokens(chainId)` to sweep every numeraire.
 * `allowFailure: true` so an empty bucket (claim reverts NoFeesToClaim) doesn't
 * fail the batch — which is what makes over-listing fee tokens safe, at the cost of
 * a little gas per empty pair. Returns the tx hash.
 */
export async function claimAllClankerRecipients(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  recipients: Address[],
  chainId: number = 8453,
  feeTokens: Address[] = [getChain(chainId).weth],
): Promise<Hex> {
  const c = getChain(chainId);
  const uniqueRecipients = [...new Set(recipients.map((r) => getAddress(r)))];
  const uniqueFeeTokens = [...new Set(feeTokens.map((t) => getAddress(t)))];
  const calls = uniqueRecipients.flatMap((r) =>
    uniqueFeeTokens.map((t) => ({
      target: c.feeLocker,
      allowFailure: true,
      callData: encodeFunctionData({
        abi: feeLockerAbi,
        functionName: "claim",
        args: [r, t],
      }),
    })),
  );
  return walletClient.writeContract({
    address: MULTICALL3,
    abi: multicall3Abi,
    functionName: "aggregate3",
    args: [calls],
  });
}

// ── LP fee-conversion locker: harvest a token's pool fees into the FeeLocker ──

const lpLockerAbi = [
  {
    type: "function",
    name: "collectRewards",
    stateMutability: "nonpayable",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
  },
] as const;

/** Harvest a token's accrued LP fees from the pool into the FeeLocker (permissionless). */
export async function collectClankerRewards(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  token: Address,
  chainId: number = 8453,
  /**
   * Locker holding THIS token's positions. Clanker migrated lockers on-chain, and
   * `collectRewards` reverts when aimed at the wrong one — in both directions
   * (verified on-chain). Callers with a mixed-vintage fleet must resolve it per
   * token via `pickLocker`; omitting it keeps the chain's current locker, which is
   * correct for anything launched after the migration.
   */
  locker?: Address,
): Promise<Hex> {
  return walletClient.writeContract({
    address: locker ?? getChain(chainId).clankerLocker,
    abi: lpLockerAbi,
    functionName: "collectRewards",
    args: [getAddress(token)],
  });
}

/** ABI fragment for simulating `collectRewards` when probing which locker owns a token. */
export const collectRewardsAbi = lpLockerAbi;

// ── Per-token realized numeraire, parsed from the collectRewards tx receipt ──

const claimedRewardsEvent = parseAbiItem(
  "event ClaimedRewards(address indexed token, uint256 amount0, uint256 amount1, uint256[] rewards0, uint256[] rewards1)",
);
const feesSwappedEvent = parseAbiItem(
  "event FeesSwapped(address indexed token, address indexed rewardToken, uint256 amountSwapped, address indexed swappedToken, uint256 amountOut)",
);

/**
 * Numeraire realized for `token` in a `collectRewards` tx, in raw units of
 * `feeToken`. All our recipients are "Paired", so the whole token side is swapped
 * into the pool's paired token:
 *
 *   realized = (numeraire side of ClaimedRewards) + Σ(FeesSwapped.amountOut → numeraire)
 *
 * `feeToken` MUST be the token's actual paired token. It drives two independent
 * things and getting either wrong is a silent money bug:
 *   1. the Uniswap v4 currency ordering (currencies sort ascending by address), so
 *      whether the numeraire side is `amount0` or `amount1`;
 *   2. which `FeesSwapped` outputs count — the locker can emit swaps into other
 *      tokens in the same tx, and those are not this pool's revenue.
 *
 * Returns 0n if the harvest collected nothing (a no-op collect).
 */
export function parseHarvestedFees(
  receipt: TransactionReceipt,
  token: Address,
  feeToken: Address,
  chainId: number = 8453,
  /** The locker the harvest went through (its logs are the only ones read). Defaults to the chain's current one. */
  locker?: Address,
): bigint {
  const lockerLc = (locker ?? getChain(chainId).clankerLocker).toLowerCase();
  const tokenLc = token.toLowerCase();
  const feeTokenLc = feeToken.toLowerCase();
  const feeTokenIsCurrency0 = feeTokenLc < tokenLc; // Uniswap v4 sorts currencies ascending
  let realized = BigInt(0);

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== lockerLc) continue;
    try {
      const d = decodeEventLog({ abi: [claimedRewardsEvent, feesSwappedEvent], data: log.data, topics: log.topics });
      if (d.eventName === "ClaimedRewards") {
        const a = d.args as { token: string; amount0: bigint; amount1: bigint };
        if (a.token.toLowerCase() !== tokenLc) continue;
        realized += feeTokenIsCurrency0 ? a.amount0 : a.amount1; // the numeraire-denominated side
      } else if (d.eventName === "FeesSwapped") {
        const a = d.args as { token: string; swappedToken: string; amountOut: bigint };
        if (a.token.toLowerCase() !== tokenLc) continue;
        if (a.swappedToken.toLowerCase() === feeTokenLc) realized += a.amountOut; // converted side
      }
    } catch {
      /* not one of our events */
    }
  }
  return realized;
}

/**
 * @deprecated WETH-only shorthand for `parseHarvestedFees`. Correct ONLY for a
 * WETH-paired token; for any other numeraire it reads the wrong side of
 * `ClaimedRewards` and drops the converted side entirely. Prefer
 * `parseHarvestedFees` with the token's paired token.
 */
export function parseHarvestedWeth(
  receipt: TransactionReceipt,
  token: Address,
  chainId: number = 8453,
  locker?: Address,
): bigint {
  return parseHarvestedFees(receipt, token, getChain(chainId).weth, chainId, locker);
}
