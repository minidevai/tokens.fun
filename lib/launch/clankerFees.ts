/**
 * Clanker fee claiming on Base. Fundamentally different from Doppler's single
 * `StreamableFeesLockerV2.collectFees(poolId)`:
 *
 * The FeeConversion locker auto-collects LP fees on every swap and (because we
 * set every recipient to token:"Paired") credits each recipient's share in WETH
 * to the ClankerFeeLocker. Each recipient then withdraws permissionlessly.
 *
 * We use the SDK's typed methods rather than hand-rolled ABIs:
 *   availableRewards({token, rewardRecipient}) -> claimable WETH (bigint)
 *   claimRewards({token, rewardRecipient})     -> withdraw (permissionless)
 *
 * Claims are permissionless: the cron's hot wallet can trigger a claim and the
 * funds land at the recorded recipient regardless of who signs.
 */
import { Clanker } from "clanker-sdk/v4";
import type { Address, Hex } from "viem";

/** Verified Clanker v4 Base (8453) addresses. Recorded on the token for the admin UI. */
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

function clankerFor(clients: ClankerFeeClients): Clanker {
  return new Clanker({ wallet: clients.walletClient, publicClient: clients.publicClient });
}

const lpLockerAbi = [
  {
    type: "function",
    name: "collectRewards",
    stateMutability: "nonpayable",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
  },
] as const;

/**
 * Harvest a token's accrued LP fees from the pool into the FeeLocker
 * (permissionless). The fee-conversion locker also collects on each swap, but
 * calling this before claiming guarantees the latest fees are swept first.
 * Returns the tx hash.
 */
export async function collectClankerRewards(
  clients: ClankerFeeClients,
  token: Address,
): Promise<Hex> {
  return clients.walletClient.writeContract({
    address: CLANKER_BASE.lpLockerFeeConversion,
    abi: lpLockerAbi,
    functionName: "collectRewards",
    args: [token],
  });
}

/** Claimable WETH (raw wei) for a reward recipient on a given Clanker token. */
export async function availableClankerRewards(
  clients: ClankerFeeClients,
  token: Address,
  rewardRecipient: Address,
): Promise<bigint> {
  return clankerFor(clients).availableRewards({ token, rewardRecipient });
}

/**
 * Withdraw a recipient's accrued fees (WETH) for a Clanker token. Permissionless —
 * funds go to the recorded recipient. Returns the claim tx hash; throws on error.
 */
export async function claimClankerRewards(
  clients: ClankerFeeClients,
  token: Address,
  rewardRecipient: Address,
): Promise<Hex> {
  const res = await clankerFor(clients).claimRewards({ token, rewardRecipient });
  if (res.error) {
    throw new Error(`Clanker claim failed: ${res.error.message ?? String(res.error)}`);
  }
  return res.txHash as Hex;
}
