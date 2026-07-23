/**
 * Clanker fee claiming + accounting on Base.
 *
 * CRITICAL model (verified against ClankerFeeLocker + ClankerLpLockerFeeConversion
 * source, and the SDK CLI docs):
 *
 *  - The FeeConversion locker collects a token's LP fees via `collectRewards(token)`,
 *    converts each "Paired" recipient's share to WETH, and calls
 *    `feeLocker.storeFees(recipient, WETH, amount)`.
 *  - The FeeLocker is keyed `feesToClaim[recipient][WETH]` — AGGREGATED across every
 *    pool. There is NO per-pool claim. `claim(recipient, WETH)` drains that
 *    recipient's entire WETH balance across all their tokens.
 *  - Therefore CLAIMING is per-recipient (WETH), not per-token. Passing the clanker
 *    token as the fee-token reads/claims the wrong (empty) bucket — that was the P0.
 *
 * ACCOUNTING is captured per-token at harvest time from the `collectRewards` tx
 * (ClaimedRewards + FeesSwapped events), so per-token revenue stays attributable
 * without touching the aggregate locker balance.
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

// ── FeeLocker: claim/read a recipient's WETH (aggregate across all their pools) ──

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

/** A recipient's claimable WETH (raw wei), aggregated across every Clanker pool. */
export async function availableClankerWeth(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  recipient: Address,
  chainId: number = 8453,
): Promise<bigint> {
  const c = getChain(chainId);
  return publicClient.readContract({
    address: c.feeLocker,
    abi: feeLockerAbi,
    functionName: "availableFees",
    args: [getAddress(recipient), c.weth],
  }) as Promise<bigint>;
}

/**
 * Withdraw a recipient's accrued WETH (permissionless — funds always go to the
 * recorded recipient, never the signer). Drains the recipient's full WETH balance
 * across all their Clanker tokens. Returns the tx hash.
 */
export async function claimClankerWeth(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  recipient: Address,
  chainId: number = 8453,
): Promise<Hex> {
  const c = getChain(chainId);
  return walletClient.writeContract({
    address: c.feeLocker,
    abi: feeLockerAbi,
    functionName: "claim",
    args: [getAddress(recipient), c.weth],
  });
}

/**
 * Claim WETH for MANY recipients in one tx via Multicall3. Each `claim(recipient,
 * WETH)` is permissionless and pays the recipient (never msg.sender), so batching
 * them lets a single caller push every beneficiary's fees to their own wallet in
 * one signature. `allowFailure: true` so a recipient with a zero balance (whose
 * claim reverts NoFeesToClaim) doesn't fail the whole batch. Returns the tx hash.
 */
export async function claimAllClankerRecipients(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  recipients: Address[],
  chainId: number = 8453,
): Promise<Hex> {
  const c = getChain(chainId);
  const unique = [...new Set(recipients.map((r) => getAddress(r)))];
  const calls = unique.map((r) => ({
    target: c.feeLocker,
    allowFailure: true,
    callData: encodeFunctionData({
      abi: feeLockerAbi,
      functionName: "claim",
      args: [r, c.weth],
    }),
  }));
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
): Promise<Hex> {
  return walletClient.writeContract({
    address: getChain(chainId).clankerLocker,
    abi: lpLockerAbi,
    functionName: "collectRewards",
    args: [getAddress(token)],
  });
}

// ── Per-token realized WETH, parsed from the collectRewards tx receipt ──

const claimedRewardsEvent = parseAbiItem(
  "event ClaimedRewards(address indexed token, uint256 amount0, uint256 amount1, uint256[] rewards0, uint256[] rewards1)",
);
const feesSwappedEvent = parseAbiItem(
  "event FeesSwapped(address indexed token, address indexed rewardToken, uint256 amountSwapped, address indexed swappedToken, uint256 amountOut)",
);

/**
 * WETH realized for `token` in a `collectRewards` tx. All our recipients are
 * "Paired", so the whole non-WETH side is swapped to WETH:
 *   realized WETH = (WETH-side of ClaimedRewards) + Σ(FeesSwapped.amountOut → WETH)
 * Returns 0n if the harvest collected nothing (a no-op collect).
 */
export function parseHarvestedWeth(receipt: TransactionReceipt, token: Address, chainId: number = 8453): bigint {
  const chain = getChain(chainId);
  const tokenLc = token.toLowerCase();
  const wethIsCurrency0 = chain.weth.toLowerCase() < tokenLc; // Uniswap v4 sorts currencies ascending
  let realized = BigInt(0);

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== chain.clankerLocker.toLowerCase()) continue;
    try {
      const d = decodeEventLog({ abi: [claimedRewardsEvent, feesSwappedEvent], data: log.data, topics: log.topics });
      if (d.eventName === "ClaimedRewards") {
        const a = d.args as { token: string; amount0: bigint; amount1: bigint };
        if (a.token.toLowerCase() !== tokenLc) continue;
        realized += wethIsCurrency0 ? a.amount0 : a.amount1; // the WETH-denominated side
      } else if (d.eventName === "FeesSwapped") {
        const a = d.args as { token: string; swappedToken: string; amountOut: bigint };
        if (a.token.toLowerCase() !== tokenLc) continue;
        if (a.swappedToken.toLowerCase() === chain.weth.toLowerCase()) realized += a.amountOut; // converted side
      }
    } catch {
      /* not one of our events */
    }
  }
  return realized;
}
