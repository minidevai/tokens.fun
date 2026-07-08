/**
 * Clanker-on-Arbitrum fee claiming. This is the flow the Arbitrum UI uses —
 * fundamentally different from Doppler's single `StreamableFeesLockerV2.collectFees`.
 *
 * Verified on Arbitrum mainnet (collect tx 0xe445ae45…): the LP fee flows
 *   pool → LpLocker.collectRewards(token) → feeLocker (per-owner accrual)
 * and each recipient then withdraws via feeLocker.claim. With every recipient
 * set to token:"Paired", balances land in WETH (fee-conversion locker).
 *
 *   1. LpLocker.collectRewards(token)              — permissionless harvest
 *   2. feeLocker.availableFees(feeOwner, token)    — read claimable
 *   3. feeLocker.claim(feeOwner, token)            — withdraw
 */
import type { Address, Hex } from "viem";

/** Verified Clanker v4 Arbitrum addresses (also present in clanker-sdk ClankerDeployments[42161]). */
export const CLANKER_ARBITRUM = {
  factory: "0xEb9D2A726Edffc887a574dC7f46b3a3638E8E44f" as Address,
  lpLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68" as Address,
  feeLocker: "0x92C0DCbAba17b0F5f3a7537dA82c0F80520e4dF6" as Address,
  vault: "0xa1da0600Eb4A9F3D4a892feAa2c2caf80A4A2f14" as Address,
  weth: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1" as Address,
} as const;

const lpLockerAbi = [
  {
    type: "function",
    name: "collectRewards",
    stateMutability: "nonpayable",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
  },
] as const;

const feeLockerAbi = [
  {
    type: "function",
    name: "availableFees",
    stateMutability: "view",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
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

/** Harvest pool fees into the fee locker (permissionless). Returns the tx hash. */
export async function collectClankerRewards(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  tokenAddress: Address,
): Promise<Hex> {
  return walletClient.writeContract({
    address: CLANKER_ARBITRUM.lpLocker,
    abi: lpLockerAbi,
    functionName: "collectRewards",
    args: [tokenAddress],
  });
}

/** Read a recipient's claimable balance of `feeToken` (WETH or the clanker token). */
export async function availableClankerFees(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any,
  feeOwner: Address,
  feeToken: Address,
): Promise<bigint> {
  return publicClient.readContract({
    address: CLANKER_ARBITRUM.feeLocker,
    abi: feeLockerAbi,
    functionName: "availableFees",
    args: [feeOwner, feeToken],
  });
}

/** Withdraw a recipient's accrued fees of `feeToken`. Returns the tx hash. */
export async function claimClankerFees(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  feeOwner: Address,
  feeToken: Address,
): Promise<Hex> {
  return walletClient.writeContract({
    address: CLANKER_ARBITRUM.feeLocker,
    abi: feeLockerAbi,
    functionName: "claim",
    args: [feeOwner, feeToken],
  });
}
