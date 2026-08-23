/**
 * Clanker admin operations (reward-recipient / reward-admin updates + vault claim)
 * for the coin admin page. Read helpers hydrate the UI; write helpers return a tx
 * hash. All are keyed by the launched token address.
 *
 * Contracts (Base):
 *   - LP fee-conversion locker (0x63D2…3496): tokenRewards / updateRewardRecipient /
 *     updateRewardAdmin. Each reward position has an admin; only that admin can move
 *     the position's recipient or admin.
 *   - Vault (0x8E845…ADF6C): allocation / amountAvailableToClaim / claim(token,recipient).
 *
 * Signatures verified against clanker-sdk write-clanker-contracts ABIs.
 */
import { getAddress, type Address, type Hex } from "viem";
import { getChain } from "@/lib/chains/registry";
import { lockerCandidates } from "@/lib/launch/clankerFeeCronPlan";

// ── LP fee-conversion locker: reward positions + admin updates ──────────────
const lpLockerAdminAbi = [
  {
    type: "function",
    name: "tokenRewards",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          {
            name: "poolKey",
            type: "tuple",
            components: [
              { name: "currency0", type: "address" },
              { name: "currency1", type: "address" },
              { name: "fee", type: "uint24" },
              { name: "tickSpacing", type: "int24" },
              { name: "hooks", type: "address" },
            ],
          },
          { name: "positionId", type: "uint256" },
          { name: "numPositions", type: "uint256" },
          { name: "rewardBps", type: "uint16[]" },
          { name: "rewardAdmins", type: "address[]" },
          { name: "rewardRecipients", type: "address[]" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "updateRewardRecipient",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "rewardIndex", type: "uint256" },
      { name: "newRecipient", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "updateRewardAdmin",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "rewardIndex", type: "uint256" },
      { name: "newAdmin", type: "address" },
    ],
    outputs: [],
  },
] as const;

// ── Vault: allocation + claim ────────────────────────────────────────────────
const vaultAbi = [
  {
    type: "function",
    name: "allocation",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      { name: "tokenAddress", type: "address" },
      { name: "amountTotal", type: "uint256" },
      { name: "amountClaimed", type: "uint256" },
      { name: "lockupEndTime", type: "uint256" },
      { name: "vestingEndTime", type: "uint256" },
      { name: "admin", type: "address" },
    ],
  },
  {
    type: "function",
    name: "amountAvailableToClaim",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "recipient", type: "address" },
    ],
    outputs: [],
  },
] as const;

export interface ClankerRewardPosition {
  index: number;
  recipient: string;
  admin: string;
  bps: number;
}

/**
 * Read the token's reward positions (recipient + admin + bps per position).
 *
 * Searches every locker `lockerCandidates` names, current first, and returns
 * the first one that actually holds the token.
 *
 * WHY THE SEARCH
 * --------------
 * Clanker migrated its Robinhood LP locker at block 31083629. Coins launched
 * before it keep their positions in the legacy locker; coins launched after are
 * in the current one. Reading only `getChain().clankerLocker` made every
 * pre-migration coin render "No reward positions found for this token" — while
 * its positions sat intact one contract over. Verified on-chain 2026-08-24:
 * $ELEVEN (0xc7C557b3…) is empty in the current locker and 5000/4000/1000 in
 * the legacy one; a post-migration coin is the exact mirror.
 *
 * That was not a caught error. The locker does not revert for a token it does
 * not hold — it returns a fully ZEROED struct, so the read succeeded and
 * honestly reported nothing. Nothing was logged and no error ever surfaced.
 *
 * It also cost money rather than just display: `useClankerAdmin` derives the
 * claim recipients FROM this list, so an empty result emptied "claimable" and
 * disabled "Claim for all". Earned fees could not be claimed through the UI.
 *
 * `clankerFeeCronPlan.lockerCandidates()` is the single source of truth for
 * which lockers exist per chain, deliberately reused here so the admin page and
 * the fee cron can never disagree about where a coin's rewards live. Chains
 * with no migration return one candidate, so they pay no extra call.
 */
export async function readClankerRewardPositions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  token: Address,
  chainId: number = 8453,
): Promise<ClankerRewardPosition[]> {
  const wanted = getAddress(token);

  for (const locker of lockerCandidates(chainId)) {
    let info: {
      rewardBps: readonly number[];
      rewardAdmins: readonly string[];
      rewardRecipients: readonly string[];
    };
    try {
      info = (await publicClient.readContract({
        address: locker,
        abi: lpLockerAdminAbi,
        functionName: "tokenRewards",
        args: [wanted],
      })) as typeof info;
    } catch {
      // A locker that reverts for this token simply does not hold it. Keep
      // searching — aborting here would hide positions the next locker has.
      continue;
    }

    const recipients = info?.rewardRecipients ?? [];
    // An empty list is this locker saying "not mine", not a final answer.
    if (recipients.length === 0) continue;

    return recipients.map((recipient, index) => ({
      index,
      recipient,
      admin: info.rewardAdmins[index] ?? "",
      bps: Number(info.rewardBps[index] ?? 0),
    }));
  }

  // Genuinely held by no locker we know about.
  return [];
}

export interface ClankerVaultInfo {
  amountTotal: bigint;
  amountClaimed: bigint;
  available: bigint;
  lockupEnd: number;
  vestingEnd: number;
  admin: string;
}

/** Read the token's vault allocation + currently-claimable amount. Null if no vault. */
export async function readClankerVault(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  token: Address,
  chainId: number = 8453,
): Promise<ClankerVaultInfo | null> {
  try {
    const vault = getChain(chainId).clankerVault;
    const [alloc, available] = await Promise.all([
      publicClient.readContract({
        address: vault,
        abi: vaultAbi,
        functionName: "allocation",
        args: [getAddress(token)],
      }) as Promise<readonly [string, bigint, bigint, bigint, bigint, string]>,
      publicClient.readContract({
        address: vault,
        abi: vaultAbi,
        functionName: "amountAvailableToClaim",
        args: [getAddress(token)],
      }) as Promise<bigint>,
    ]);
    if (alloc[1] === BigInt(0)) return null; // amountTotal 0 → no vault
    return {
      amountTotal: alloc[1],
      amountClaimed: alloc[2],
      available,
      lockupEnd: Number(alloc[3]),
      vestingEnd: Number(alloc[4]),
      admin: alloc[5],
    };
  } catch {
    return null;
  }
}

/** Move a reward position's recipient. Caller must be that position's on-chain admin. */
export async function updateClankerRewardRecipient(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  token: Address,
  rewardIndex: number,
  newRecipient: Address,
  chainId: number = 8453,
): Promise<Hex> {
  return walletClient.writeContract({
    address: getChain(chainId).clankerLocker,
    abi: lpLockerAdminAbi,
    functionName: "updateRewardRecipient",
    args: [getAddress(token), BigInt(rewardIndex), getAddress(newRecipient)],
  });
}

/** Move a reward position's admin. Caller must be that position's current admin. */
export async function updateClankerRewardAdmin(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  token: Address,
  rewardIndex: number,
  newAdmin: Address,
  chainId: number = 8453,
): Promise<Hex> {
  return walletClient.writeContract({
    address: getChain(chainId).clankerLocker,
    abi: lpLockerAdminAbi,
    functionName: "updateRewardAdmin",
    args: [getAddress(token), BigInt(rewardIndex), getAddress(newAdmin)],
  });
}

/** Claim vested tokens to `recipient`. Permissioned to the vault admin on-chain. */
export async function claimClankerVault(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  token: Address,
  recipient: Address,
  chainId: number = 8453,
): Promise<Hex> {
  return walletClient.writeContract({
    address: getChain(chainId).clankerVault,
    abi: vaultAbi,
    functionName: "claim",
    args: [getAddress(token), getAddress(recipient)],
  });
}
