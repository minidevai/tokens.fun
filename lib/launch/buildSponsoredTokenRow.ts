/**
 * Build the deployedTokens insert row for a SPONSORED (gas-paid-by-platform) launch.
 *
 * Money-surface invariant: the stored `deployerAddress` (and tokenAdmin/originalAdmin)
 * is the CREATOR's reward-recipient wallet — NEVER the gas wallet that signed the tx.
 * The platform-shown deployer must be the user, not our relayer. Chain-specific fields
 * (locker, WETH, hook, fee config) come from the registry so this works on Base AND
 * Robinhood identically.
 */
import { FEE_CONFIGS } from "clanker-sdk";
import { nanoid } from "nanoid";
import { getChain } from "@/lib/chains/registry";

export interface SponsoredRewardRecipient {
  recipient: string;
  admin: string;
  bps: number;
}

export interface SponsoredTokenRowParams {
  chainId: number;
  userId: string;
  tokenAddress: string;
  txHash: string;
  /** The creator's reward-recipient wallet — stored as the deployer/admin. */
  creatorWallet: string;
  name: string;
  symbol: string;
  poolId: string | null;
  rewardRecipients: SponsoredRewardRecipient[];
  imageUrl?: string | null;
  description?: string | null;
  socialMediaUrls?: { platform: string; url: string }[] | null;
  startingMarketCapEth?: string | null;
  creatorTwitterHandle?: string | null;
  creatorTwitterUserId?: string | null;
  creatorFarcasterFid?: number | null;
  creatorFarcasterUsername?: string | null;
  vault?: { percentage: number; lockupDays: number; vestingDays?: number; recipient: string } | null;
}

export function buildSponsoredTokenRow(p: SponsoredTokenRowParams) {
  const chain = getChain(p.chainId);
  const creator = p.creatorWallet.toLowerCase();

  return {
    id: nanoid(),
    userId: p.userId,
    tokenAddress: p.tokenAddress.toLowerCase(),
    name: p.name,
    symbol: p.symbol,
    decimals: 18,
    totalSupply: "100000000000000000000000000000",
    txHash: p.txHash,

    // ── Money-surface invariant: deployer/admin = the CREATOR, not the gas wallet.
    deployerAddress: creator,
    tokenAdmin: creator,
    originalAdmin: creator,

    imageUrl: p.imageUrl ?? null,
    description: p.description ?? null,
    socialMediaUrls: p.socialMediaUrls ?? null,

    // ── Launch protocol + chain (registry-driven, works on Base and Robinhood).
    protocol: "clanker" as const,
    chainId: p.chainId,
    poolId: p.poolId,
    poolHook: chain.poolHook,
    locker: chain.clankerLocker,
    pairedToken: chain.weth,
    feeType: chain.feeType,
    feeConfig: chain.feeType === "static" ? FEE_CONFIGS.StaticBasic : FEE_CONFIGS.Dynamic3,

    // Vault/vesting (display).
    vaultAddress: p.vault?.recipient ?? null,
    vaultPercentage: p.vault?.percentage ?? null,
    vaultLockupSeconds: p.vault ? p.vault.lockupDays * 86400 : null,
    vaultVestingSeconds: p.vault?.vestingDays ? p.vault.vestingDays * 86400 : null,
    startingMarketCapEth: p.startingMarketCapEth ?? null,

    rewardRecipients: p.rewardRecipients,

    // Provenance: a sponsored launch from the website UI.
    contextInterface: "tokens.fun",
    contextPlatform: "web",
    source: "website-sponsored",
    isVerified: false,
    isActive: true,

    // Creator socials (verified server-side, never from the client body).
    creatorFarcasterFid: p.creatorFarcasterFid ?? null,
    creatorFarcasterUsername: p.creatorFarcasterUsername ?? null,
    creatorTwitterHandle: p.creatorTwitterHandle ?? null,
    creatorTwitterUserId: p.creatorTwitterUserId ?? null,
  };
}
