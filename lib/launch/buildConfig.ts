/**
 * Form -> NormalizedLaunchConfig bridge for Arbitrum/Clanker launches.
 *
 * Encodes the product economics verified on-chain: 40% platform / 50% creator
 * / 10% MINI buyback, all paid in WETH (the provider sets token:"Paired").
 * If no buyback wallet is configured, the 10% folds into the creator so the
 * split still sums to 100%.
 */
import type { Address } from "viem";
import type { LaunchRewardRecipient, NormalizedLaunchConfig, LaunchVesting } from "./types";

export const ARBITRUM_SPLIT_BPS = {
  platform: 4000,
  creator: 5000,
  buyback: 1000,
} as const;

export interface LaunchFormInput {
  name: string;
  symbol: string;
  tokenURI: string;
  creatorAddress: Address;
  platformWallet: Address;
  buybackWallet?: Address;
  description?: string;
  socialMediaUrls?: { platform: string; url: string }[];
  devBuyEth?: number;
  vesting?: LaunchVesting;
}

export function buildArbitrumLaunchConfig(input: LaunchFormInput): NormalizedLaunchConfig {
  const hasBuyback = Boolean(input.buybackWallet);

  const rewardRecipients: LaunchRewardRecipient[] = [
    { address: input.platformWallet, bps: ARBITRUM_SPLIT_BPS.platform, role: "platform" },
    {
      address: input.creatorAddress,
      // creator absorbs the buyback share when there is no buyback wallet
      bps: hasBuyback
        ? ARBITRUM_SPLIT_BPS.creator
        : ARBITRUM_SPLIT_BPS.creator + ARBITRUM_SPLIT_BPS.buyback,
      role: "creator",
    },
    ...(hasBuyback
      ? [
          {
            address: input.buybackWallet as Address,
            bps: ARBITRUM_SPLIT_BPS.buyback,
            role: "buyback" as const,
          },
        ]
      : []),
  ];

  return {
    name: input.name,
    symbol: input.symbol,
    tokenURI: input.tokenURI,
    creatorAddress: input.creatorAddress,
    rewardRecipients,
    metadata: {
      description: input.description,
      socialMediaUrls: input.socialMediaUrls,
    },
    ...(input.devBuyEth && input.devBuyEth > 0 ? { devBuyEth: input.devBuyEth } : {}),
    ...(input.vesting ? { vesting: input.vesting } : {}),
  };
}
