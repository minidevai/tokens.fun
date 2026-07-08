/**
 * LaunchProvider — the chain-agnostic launch abstraction.
 *
 * The create flow, save-deployment, and the chain toggle all speak this one
 * interface. Each chain's provider (DopplerProvider for Base, ClankerProvider
 * for Arbitrum) translates a NormalizedLaunchConfig into its own protocol's
 * params and executes the deploy. Selection is by chainId (see ./registry).
 */
import type { Address, Hex } from "viem";
import type { LaunchProtocol } from "@/lib/chains/registry";

export type RewardRole = "platform" | "creator" | "buyback" | "referrer" | "protocol";

/** A single fee-reward recipient. bps across all recipients must sum to 10000. */
export interface LaunchRewardRecipient {
  address: Address;
  bps: number;
  role: RewardRole;
}

export interface LaunchVesting {
  /** % of total supply to lock/vest. */
  percentage: number;
  /** Cliff duration in days. */
  lockupDays: number;
  /** Linear vesting duration in days (after the cliff). */
  vestingDays?: number;
  recipient?: Address;
}

/**
 * Chain-agnostic launch config. The create form produces this; each provider
 * maps it to its protocol's native shape.
 */
export interface NormalizedLaunchConfig {
  name: string;
  symbol: string;
  /** IPFS image (or metadata) URI. */
  tokenURI: string;
  /** Token admin / creator. */
  creatorAddress: Address;
  /** Fee split — e.g. 40% platform / 50% creator / 10% buyback. Sums to 10000 bps. */
  rewardRecipients: LaunchRewardRecipient[];
  metadata?: {
    description?: string;
    socialMediaUrls?: { platform: string; url: string }[];
  };
  /** Optional initial buy executed in the deploy tx (in ETH). */
  devBuyEth?: number;
  vesting?: LaunchVesting;
}

export interface LaunchDeployResult {
  tokenAddress: Address;
  txHash: Hex;
  chainId: number;
  protocol: LaunchProtocol;
  poolId?: Hex;
  locker?: Address;
}

export interface LaunchClients {
  // viem PublicClient / WalletClient — kept loose to avoid version-coupling here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any;
}

export interface LaunchProvider {
  readonly chainId: number;
  readonly protocol: LaunchProtocol;
  deploy(config: NormalizedLaunchConfig, clients: LaunchClients): Promise<LaunchDeployResult>;
}
