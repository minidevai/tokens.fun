"use client";

import { CardData } from "@/types/card";
import { getChain } from "@/lib/chains/registry";
import ChainBadge from "@/components/ChainBadge";
import { useState } from "react";
import {
  useTokenData,
  type HolderData,
  type DevBuyData,
} from "@/hooks/useTokenData";
import CTAButton from "../ui/CTAButton";
import clsx from "clsx";
import { changeColorClass } from "@/lib/format/changeColor";
import { IoGlobeOutline, IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";
import { FaDiscord, FaXTwitter, FaTelegram } from "react-icons/fa6";
import { SiFarcaster } from "react-icons/si";
import ActivitiesList from "./ActivitiesList";
import HoldersList from "./HoldersList";
import DetailsList from "./DetailsList";
import TokenomicsList from "./TokenomicsList";
import CreatorProfileChip, { type CreatorProfile } from "./CreatorProfileChip";
import type { Details } from "@/types/details";
import type { Tokenomics } from "@/types/tokenomics";

export interface TokenDetails {
  contractAddress: string;
  poolAddress: string;
  chainId: number;
  symbol: string;
  pair: string;
  supply: string;
  deployedAt: string;
  startingMarketCap?: number;
  priceUsd?: number;
  socialLinks?: Array<{ name: string; link: string }>;
  market?: {
    marketCap?: number;
    volume24h?: number;
    priceChangePercent24h?: number;
    priceChangePercent1h?: number;
    priceChangePercent6h?: number;
  };
  user?: {
    pfp_url?: string;
    username?: string;
    display_name?: string;
  };
  // Tokenomics data from our database
  devBuyEthAmount?: string | null;
  vaultPercentage?: string | null;
  vaultLockupDays?: string | null;
  // Clanker vault data for external tokens
  clankerVaultPercentage?: string | null;
  clankerLockupEnd?: number | null;
  clankerVestingEnd?: number | null;
  // Deployer info
  deployerAddress?: string | null;
  // Token admin (owner who receives fees)
  tokenAdmin?: string | null;
  // Admin and Creator from fee recipients
  adminAddress?: string | null;
  creatorAddress?: string | null;
  poolHook?: string | null;
  locker?: string | null;
  feeType?: string | null;
  // Launch protocol ("clanker" | "doppler") — drives the Interface label so a
  // Doppler token never shows "Clanker" and vice versa.
  protocol?: string | null;
}

interface CoinDetailsPageProps {
  data: CardData;
  tokenDetails: TokenDetails;
}

// Helper to build Details from token data
function buildDetailsFromToken(token: TokenDetails): Details {
  const chainName =
    token.chainId === 8453
      ? "Base"
      : token.chainId === 4663
        ? "Robinhood Chain"
        : token.chainId === 10143
          ? "Monad"
          : "Unknown";
  const deployedDate = new Date(token.deployedAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  // Use deployer address if available, otherwise fallback to contract address
  const deployerAddr = token.deployerAddress || token.contractAddress;
  const creatorDisplay =
    token.user?.username ??
    `${deployerAddr.slice(0, 6)}...${deployerAddr.slice(-4)}`;

  // Label the interface by the token's actual launch protocol. Doppler tokens
  // read "Doppler"; Clanker and external/unknown imports read "Clanker" (the
  // historical default for address-imported Base tokens).
  const interfaceLabel = token.protocol === "doppler" ? "Doppler" : "Clanker";

  return {
    interface: interfaceLabel,
    platform: chainName,
    contractAddress: token.contractAddress,
    deployerAddress: token.deployerAddress || null,
    adminAddress: token.adminAddress || null,
    creatorAddress: token.creatorAddress || null,
    creator: creatorDisplay,
    created: deployedDate,
    castHash: token.poolAddress.slice(0, 20) + "...",
  };
}

// Helper to build Tokenomics from token data
function buildTokenomicsFromToken(
  token: TokenDetails,
  dexData?: {
    liquidity?: { usd?: number };
    fdv?: number;
    marketCap?: number;
  } | null,
  vaultData?: {
    hasVault: boolean;
    vaultedPercentage?: string;
    isLocked?: boolean;
    isVesting?: boolean;
    isFullyVested?: boolean;
    lockupEnd?: number;
    vestingEnd?: number;
    remainingLocked?: string;
    totalAmount?: string;
    decimals?: number;
  } | null,
  holderData?: HolderData | null,
  devBuyData?: DevBuyData | null,
): Tokenomics {
  const startingMcap = token.startingMarketCap
    ? `${token.startingMarketCap.toFixed(2)} ETH`
    : "—";

  // devBuy: First check our database, then API-fetched devBuy, then show 0 if we have data but it's 0
  let devBuyDisplay = "—";
  if (token.devBuyEthAmount) {
    devBuyDisplay = `${parseFloat(token.devBuyEthAmount).toFixed(4)} ETH`;
  } else if (
    devBuyData?.devBuyEth !== null &&
    devBuyData?.devBuyEth !== undefined
  ) {
    devBuyDisplay =
      devBuyData.devBuyEth > 0 ? `${devBuyData.devBuyEth.toFixed(4)} ETH` : "0";
  }

  let vaultDisplay = "0%";
  let unlockDateDisplay = "N/A";
  let fullyVestedDisplay = "N/A";
  let warningLabel = "No vault";

  // First check on-chain data from Moralis (most accurate for current state)
  if (holderData?.hasVault && holderData.vaultPercentage > 0) {
    vaultDisplay = `${holderData.vaultPercentage.toFixed(2)}%`;

    if (vaultData?.hasVault) {
      if (vaultData.lockupEnd) {
        const lockupDate = new Date(vaultData.lockupEnd * 1000);
        unlockDateDisplay = lockupDate.toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      }

      if (vaultData.vestingEnd) {
        const vestingDate = new Date(vaultData.vestingEnd * 1000);
        fullyVestedDisplay = vestingDate.toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      }

      if (vaultData.isLocked) {
        warningLabel = "Creator vault locked";
      } else if (vaultData.isVesting) {
        warningLabel = "Vesting in progress";
      } else if (vaultData.isFullyVested) {
        warningLabel =
          holderData.vaultPercentage > 0
            ? "Fully vested, unclaimed"
            : "Fully claimed";
      }
    } else {
      // Fallback: calculate unlock date from database if vault-info API fails
      if (token.vaultLockupDays && token.deployedAt) {
        const deployDate = new Date(token.deployedAt);
        const lockupMs = parseInt(token.vaultLockupDays) * 24 * 60 * 60 * 1000;
        const lockupDate = new Date(deployDate.getTime() + lockupMs);
        const now = Date.now();

        unlockDateDisplay = lockupDate.toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });

        if (now < lockupDate.getTime()) {
          warningLabel = "Creator vault locked";
        } else {
          warningLabel = "Vault active";
        }
      } else {
        warningLabel = "Vault active";
      }
    }
  } else if (vaultData?.hasVault && vaultData.vaultedPercentage) {
    // Fallback to on-chain vault contract data
    const vaultedPct = parseFloat(vaultData.vaultedPercentage);
    vaultDisplay = `${vaultedPct.toFixed(2)}%`;

    if (vaultData.lockupEnd) {
      const lockupDate = new Date(vaultData.lockupEnd * 1000);
      unlockDateDisplay = lockupDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    }

    if (vaultData.vestingEnd) {
      const vestingDate = new Date(vaultData.vestingEnd * 1000);
      fullyVestedDisplay = vestingDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    }

    if (vaultData.isLocked) {
      warningLabel = "Creator vault locked";
    } else if (vaultData.isVesting) {
      warningLabel = "Vesting in progress";
    } else if (vaultData.isFullyVested) {
      warningLabel =
        vaultedPct > 0 ? "Fully vested, unclaimed" : "Fully claimed";
    }
  } else if (token.clankerVaultPercentage) {
    // Fallback to Clanker API vault data (initial config, not current state)
    vaultDisplay = `${token.clankerVaultPercentage}%`;
    warningLabel = "Vault configured";

    if (token.clankerLockupEnd) {
      const lockupDate = new Date(token.clankerLockupEnd * 1000);
      const now = Date.now();
      unlockDateDisplay = lockupDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });

      if (now < token.clankerLockupEnd * 1000) {
        warningLabel = "Creator vault locked";
      } else if (
        token.clankerVestingEnd &&
        now < token.clankerVestingEnd * 1000
      ) {
        warningLabel = "Vesting in progress";
      } else {
        warningLabel = "Fully vested";
      }
    }

    if (token.clankerVestingEnd) {
      const vestingDate = new Date(token.clankerVestingEnd * 1000);
      fullyVestedDisplay = vestingDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    }
  }

  const holdersCount = holderData?.totalHolders || 0;
  const top10Pct = holderData?.top10HoldersPercentage || "—";

  return {
    devBuy: devBuyDisplay,
    vaulted: vaultDisplay,
    unlockDate: unlockDateDisplay,
    fullyVested: fullyVestedDisplay,
    holders: holdersCount,
    top10Holders: top10Pct !== "—" ? `${top10Pct}%` : "—",
    warnings: {
      status: "ok",
      label: warningLabel,
    },
    startingMarketCap: startingMcap,
  };
}

function AppCategoryPill({ label }: { label: string }) {
  return (
    <div className="relative flex items-center justify-center px-3 py-1 mb-1.5 rounded-full md:border animate-pill-glow overflow-hidden">
      {/* 1. Green Gradient Background Layer */}
      <div className="absolute inset-0 bg-gradient-to-r from-green-500 via-emerald-400 to-green-500" />

      {/* 2. Black Overlay Layer (keeps the center dark) */}
      <div className="absolute inset-[1.5px] bg-black/80 rounded-full z-0" />

      {/* 3. Content Layer */}
      <div className="relative flex items-center">
        <span className="text-[10px] sm:text-xs p-0.5 font-black text-green-400 uppercase tracking-tighter">
          {label}
        </span>
      </div>
    </div>
  );
}

// InfoBar component for displaying chain, contract address, owner, and deployer
function InfoBar({
  chainId,
  contractAddress,
  ownerAddress,
  creator,
}: {
  chainId: number;
  contractAddress: string;
  ownerAddress?: string | null;
  /** Verified creator social profile (Farcaster/Twitter), if any. */
  creator?: CreatorProfile | null;
}) {
  const [copiedContract, setCopiedContract] = useState(false);
  const [copiedOwner, setCopiedOwner] = useState(false);
  const [copiedDeployer, setCopiedDeployer] = useState(false);

  const chainName =
    chainId === 8453
      ? "Base"
      : chainId === 4663
        ? "Robinhood Chain"
        : chainId === 10143
          ? "Monad"
          : "Unknown";
  const shortenAddress = (addr: string) =>
    `${addr.slice(0, 6)}...${addr.slice(-4)}`;

  const copyToClipboard = async (
    text: string,
    type: "contract" | "owner" | "deployer",
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "contract") {
        setCopiedContract(true);
        setTimeout(() => setCopiedContract(false), 1500);
      } else if (type === "owner") {
        setCopiedOwner(true);
        setTimeout(() => setCopiedOwner(false), 1500);
      } else {
        setCopiedDeployer(true);
        setTimeout(() => setCopiedDeployer(false), 1500);
      }
    } catch (error) {
      console.error("Copy failed:", error);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      {/* Chain Badge */}
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-secondary">
        <ChainBadge chainId={chainId} size={20} />
        <span className="text-sm font-medium text-foreground">{chainName}</span>
      </div>

      {/* Contract Address Badge */}
      <button
        onClick={() => copyToClipboard(contractAddress, "contract")}
        className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-secondary hover:bg-gray-100 transition-colors group"
        title="Click to copy contract address"
      >
        <span className="text-sm font-medium text-foreground cursor-pointer">
          {shortenAddress(contractAddress)}
        </span>
        {copiedContract ? (
          <IoCheckmarkOutline className="w-4 h-4 text-primary" />
        ) : (
          <FiCopy className="w-4 h-4 text-muted-foreground group-hover:text-foreground" />
        )}
      </button>

      {/* Creator attribution: rich "Created by @handle" hover card for a verified
          social handle. Rendered ONLY for a real handle — never for a bare
          address — and the owner/fee-recipient badge below stays separate and
          copyable, so the creator identity is never confused with the on-chain
          owner (which can be reassigned after launch). */}
      {creator && (
        <CreatorProfileChip
          handle={creator.handle}
          platform={creator.platform}
          avatarUrl={creator.avatarUrl}
        />
      )}
      {ownerAddress && (
        <button
          onClick={() => copyToClipboard(ownerAddress, "owner")}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-secondary hover:bg-gray-100 transition-colors group"
          title="Click to copy owner (fee recipient) address"
        >
          {/* Always "Owner": this is the tokenAdmin/fee-recipient, which is not
              guaranteed to be the creator, so never label it "Created by". */}
          <span className="text-sm text-muted-foreground">Owner</span>
          <span className="text-sm font-medium text-foreground cursor-pointer">
            {shortenAddress(ownerAddress)}
          </span>
          {copiedOwner ? (
            <IoCheckmarkOutline className="w-4 h-4 text-primary" />
          ) : (
            <FiCopy className="w-4 h-4 text-muted-foreground group-hover:text-foreground" />
          )}
        </button>
      )}
    </div>
  );
}

export default function CoinDetailsPage({
  data,
  tokenDetails,
}: CoinDetailsPageProps) {
  const [activeTab, setActiveTab] = useState<
    "activity" | "holders" | "details" | "tokenomics"
  >("activity");

  const {
    activities,
    dexData,
    vaultData,
    holderData,
    devBuyData,
    loading: activitiesLoading,
  } = useTokenData(
    tokenDetails.contractAddress,
    tokenDetails.poolAddress,
    tokenDetails.chainId,
  );

  const tokenInfo = {
    address: tokenDetails.contractAddress,
    symbol: tokenDetails.symbol || data.symbol || "TOKEN",
    name: data.appName,
    imageUrl: data.tokenImage,
    poolAddress: tokenDetails.poolAddress,
    chainId: tokenDetails.chainId,
  };

  // Helper function to find social links by name
  const findSocialLink = (name: string): string | undefined => {
    return tokenDetails.socialLinks?.find(
      (link) => link.name?.toLowerCase() === name.toLowerCase(),
    )?.link;
  };

  // Get specific social links
  const websiteUrl = findSocialLink("website");
  const twitterUrl = findSocialLink("twitter") || findSocialLink("x");
  const discordUrl = findSocialLink("discord");
  const farcasterUrl = findSocialLink("farcaster");
  const telegramUrl = findSocialLink("telegram");

  // Get creator profile info for avatars
  const creatorPfp = tokenDetails.user?.pfp_url || data.creatorAvatar;
  const upscaleTwimg = (url?: string) =>
    url?.includes("twimg.com") ? url.replace("_normal.", "_400x400.") : url;
  const farcasterAvatar = data.farcasterAvatarUrl || creatorPfp;
  // Twitter icon must show the *Twitter* avatar, never the Farcaster one; only
  // fall back to a generic creator pfp when there's no Twitter-specific image.
  const twitterAvatar =
    upscaleTwimg(data.twitterAvatarUrl) || upscaleTwimg(creatorPfp);

  // Determine display name: prefer Farcaster username, then Twitter, then authorHandle
  const hasFarcaster = !!data.creatorFarcasterUsername;
  const hasTwitter = !!data.creatorTwitterHandle;

  // Verified creator identity for the "Created by @handle" hover chip. Prefer
  // Farcaster, then Twitter (matches the social section above). Null when no
  // verified handle — the chip is never shown for a bare address.
  const creator: CreatorProfile | null = hasFarcaster
    ? { handle: data.creatorFarcasterUsername!, platform: "farcaster", avatarUrl: farcasterAvatar }
    : hasTwitter
      ? { handle: data.creatorTwitterHandle!, platform: "twitter", avatarUrl: twitterAvatar }
      : null;
  const creatorName =
    data.creatorFarcasterUsername ||
    data.creatorTwitterHandle ||
    data.authorHandle;

  const firstLetter = (creatorName || "U").charAt(0).toUpperCase();
  const tokenLetter = (data.appName || data.symbol || "T")
    .charAt(0)
    .toUpperCase();

  // Gradient based on first character
  const gradientClass =
    firstLetter.charCodeAt(0) % 2 === 0
      ? "bg-gradient-to-br from-green-400 to-green-600"
      : "bg-gradient-to-br from-orange-400 to-orange-600";

  return (
    <div>
      <div className="rounded-[2.5rem] border border-border overflow-hidden">
        <div className="h-full flex flex-col bg-background text-foreground rounded-2xl p-6">
          {/* Header */}
          <div className="mb-2 min-w-0">
            <div className="flex items-center gap-3 min-w-0 justify-between">
              {/* Container renders only if at least one social handle exists */}
              <div className="flex items-center gap-3 mb-1 min-w-0 flex-wrap">
                {(hasFarcaster || hasTwitter) && (
                  <div className="flex items-center gap-4 mb-1 min-w-0 flex-wrap">
                    {/* Farcaster Section with Hover Card */}
                    {hasFarcaster && (
                      <div className="group relative flex items-center gap-2 min-w-0">
                        <div className="relative flex-shrink-0 cursor-pointer">
                          <div className="h-7 w-7 overflow-hidden rounded-full border border-white/40 bg-gray-300">
                            {farcasterAvatar ? (
                              <img
                                src={farcasterAvatar}
                                alt={data.creatorFarcasterUsername}
                                className="h-full w-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div
                                className={`h-full w-full ${gradientClass} flex items-center justify-center text-white text-[10px] font-bold`}
                              >
                                {(data.creatorFarcasterUsername || "U")
                                  .charAt(0)
                                  .toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="absolute -top-1 -right-2 bg-white rounded-full shadow-sm border border-gray-100 flex items-center justify-center">
                            <SiFarcaster className="w-3.5 h-3.5 rounded-full text-purple-700" />
                          </div>
                        </div>
                        <span className="hidden md:block text-sm font-medium text-muted-foreground truncate max-w-[100px]">
                          @{data.creatorFarcasterUsername}
                        </span>

                        {/* Farcaster Hover Card Content */}
                        <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 absolute top-full left-0 mt-3 w-72 p-3 bg-background border border-border rounded-[2rem] shadow-2xl transition-all duration-300 z-50 overflow-hidden">
                          <div className="flex flex-col gap-3">
                            <div className="flex items-center gap-3 p-4 rounded-2xl border border-border bg-secondary">
                              <div className="h-14 w-14 overflow-hidden rounded-full border border-border bg-gray-300">
                                {farcasterAvatar ? (
                                  <img
                                    src={farcasterAvatar}
                                    alt={data.creatorFarcasterUsername}
                                    className="h-full w-full object-cover"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <div
                                    className={`h-full w-full ${gradientClass} flex items-center justify-center text-white text-sm font-bold`}
                                  >
                                    {(data.creatorFarcasterUsername || "U")
                                      .charAt(0)
                                      .toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-foreground truncate">
                                  @{data.creatorFarcasterUsername}
                                </p>
                                <p className="text-[10px] text-purple-500 font-semibold uppercase tracking-wider">
                                  Farcaster Profile
                                </p>
                              </div>
                            </div>

                            {/* User Details */}
                            <div className="flex flex-col items-center text-center px-1">
                              <p className="text-sm font-bold text-foreground">
                                @{data.creatorFarcasterUsername}
                              </p>
                              <p className="text-[10px] text-purple-500 font-semibold uppercase tracking-wider mb-2">
                                Farcaster Profile
                              </p>

                              <a
                                href={`https://warpcast.com/${data.creatorFarcasterUsername}`}
                                target="_blank"
                                rel="noopener"
                                className="w-full py-2 bg-purple-700 text-white text-xs rounded-full font-bold hover:bg-purple-600 transition-colors text-center shadow-md"
                              >
                                View Full Profile
                              </a>
                            </div>
                          </div>

                          {/* Tooltip Arrow */}
                          <div className="absolute -top-1 left-6 w-3 h-3 bg-background border-t border-l border-border rotate-45"></div>
                        </div>
                      </div>
                    )}

                    {/* Twitter Section with Hover Card */}
                    {hasTwitter && (
                      <div className="group relative flex items-center gap-2 min-w-0">
                        <div className="relative flex-shrink-0 cursor-pointer">
                          <div className="h-7 w-7 overflow-hidden rounded-full border border-white/40 bg-gray-300">
                            {twitterAvatar ? (
                              <img
                                src={twitterAvatar}
                                alt={data.creatorTwitterHandle}
                                className="h-full w-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div
                                className={`h-full w-full ${gradientClass} flex items-center justify-center text-white text-[10px] font-bold`}
                              >
                                {(data.creatorTwitterHandle || "U")
                                  .charAt(0)
                                  .toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="absolute -top-1 -right-2 bg-black rounded-full flex items-center justify-center p-0.5 shadow-sm">
                            <FaXTwitter className="w-2.5 h-2.5 rounded-full text-white" />
                          </div>
                        </div>
                        <span className="hidden md:block text-sm font-medium text-muted-foreground truncate max-w-[100px]">
                          @{data.creatorTwitterHandle}
                        </span>

                        {/* Hover Card Content */}
                        <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 absolute top-full left-0 mt-3 w-56 p-4 bg-background border border-border rounded-2xl shadow-2xl transition-all duration-200 z-50">
                          <div className="flex flex-col items-center text-center gap-2">
                            <div className="h-16 w-16 overflow-hidden rounded-full border-2 border-white/20">
                              {twitterAvatar ? (
                                <img
                                  src={twitterAvatar}
                                  className="h-full w-full object-cover"
                                  alt="pfp"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="h-full w-full bg-gradient-to-br from-gray-400 to-gray-600" />
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-bold text-foreground">
                                @{data.creatorTwitterHandle}
                              </p>
                              <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">
                                X Creator
                              </p>
                            </div>
                            <a
                              href={`https://x.com/${data.creatorTwitterHandle}`}
                              target="_blank"
                              rel="noopener"
                              // Updated classes: added rounded-full and w-full
                              className="w-full py-2 bg-foreground text-background text-xs rounded-full font-bold hover:opacity-80 transition-colors text-center"
                            >
                              View Profile
                            </a>
                          </div>
                          {/* Arrow moved to top */}
                          <div className="absolute -top-1 left-4 w-2 h-2 bg-background border-t border-l border-border rotate-45"></div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {data.category && <AppCategoryPill label={data.category} />}
            </div>

            <div className="flex items-center gap-4 mb-1 min-w-0">
              <div className="h-16 w-16 md:h-20 md:w-20 overflow-hidden rounded-[1.5rem] border border-border bg-secondary flex-shrink-0">
                {data.tokenImage ? (
                  <img
                    src={data.tokenImage}
                    alt={`${data.appName} token logo`}
                    className="h-full w-full object-cover"
                    loading="eager"
                    decoding="async"
                  />
                ) : (
                  <div
                    className={`${gradientClass} h-full w-full flex items-center justify-center text-white text-2xl font-bold`}
                  >
                    {tokenLetter}
                  </div>
                )}
              </div>

              <h1 className="text-3xl font-title leading-tight break-words min-w-0">
                {data.appName}{" "}
                <span className="text-2xl text-muted-foreground">
                  ({data.symbol})
                </span>
              </h1>
            </div>

            {/* Social Links Row */}
            {(websiteUrl ||
              discordUrl ||
              twitterUrl ||
              farcasterUrl ||
              telegramUrl) && (
              <div className="flex items-center gap-2 mt-2 ml-1 min-w-0 flex-wrap">
                {websiteUrl && (
                  <a
                    href={websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 hover:bg-secondary transition-colors"
                    title="Website"
                  >
                    <IoGlobeOutline />
                  </a>
                )}
                {discordUrl && (
                  <a
                    href={discordUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 hover:bg-secondary transition-colors"
                    title="Discord"
                  >
                    <FaDiscord />
                  </a>
                )}
                {twitterUrl && (
                  <a
                    href={twitterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 hover:bg-secondary transition-colors"
                    title="Twitter/X"
                  >
                    <FaXTwitter />
                  </a>
                )}
                {farcasterUrl && (
                  <a
                    href={farcasterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 hover:bg-secondary transition-colors"
                    title="Farcaster"
                  >
                    <SiFarcaster />
                  </a>
                )}
                {telegramUrl && (
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 hover:bg-secondary transition-colors"
                    title="Telegram"
                  >
                    <FaTelegram />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Description */}
          <p className="text-sm text-subtle-foreground mb-6 break-words line-clamp-3">
            {data.description}
          </p>

          {/* Info Bar - Base | Contract | by Owner | Deployer */}
          <InfoBar
            chainId={tokenDetails.chainId}
            contractAddress={tokenDetails.contractAddress}
            ownerAddress={tokenDetails.tokenAdmin}
            creator={creator}
          />

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3 mb-4 lg:mb-10">
            {data.stats
              .filter((stat) => stat.id !== "eth")
              .map((stat) => (
                <div
                  key={stat.id}
                  className="rounded-md p-3 bg-white/3 min-w-0 overflow-hidden"
                >
                  <div className="text-xs text-muted-foreground mb-1 truncate">
                    {stat.label}
                  </div>
                  <div
                    className={clsx(
                      "text-base font-semibold truncate",
                      stat.id === "revenue" &&
                        "bg-gradient-to-br from-green-400 via-green-500 to-green-700 bg-clip-text text-transparent font-bold",

                      // Guard on the stable label, not the fragile id: the
                      // coin/agent routes build the id as mojibake ("24hâ–³") so
                      // the old id-match silently failed there (change rendered
                      // uncolored); only /app/[appId] used a clean "24h△".
                      // Keying on the label colors all three routes consistently,
                      // including a neutral (not green) 0.00%.
                      stat.label === "24h Change"
                        ? changeColorClass(parseFloat(stat.value))
                        : "text-foreground",
                    )}
                    title={stat.value}
                  >
                    {stat.value}
                  </div>
                </div>
              ))}
          </div>

          {/* Tabs (scrollable on mobile) */}
          <div className="mb-3">
            <nav className="flex gap-2 overflow-x-auto whitespace-nowrap border-b border-border/60 pb-3 scrollbar-hide">
              {[
                { key: "activity", label: "Trades" },
                { key: "holders", label: "Holders" },
                { key: "details", label: "Details" },
                { key: "tokenomics", label: "Tokenomics" },
              ].map((t) => {
                const k = t.key as
                  | "activity"
                  | "holders"
                  | "details"
                  | "tokenomics";

                const active = activeTab === k;

                return (
                  <button
                    key={k}
                    onClick={() => setActiveTab(k)}
                    aria-pressed={active}
                    className={clsx(
                      "flex-shrink-0 py-1.5 px-5 text-sm font-medium transition rounded-full truncate max-w-[140px]",
                      active
                        ? "text-primary-foreground bg-primary border border-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-auto pr-2 text-sm text-muted-foreground break-words">
            {activeTab === "activity" &&
              (activitiesLoading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
                </div>
              ) : activities.length > 0 ? (
                <ActivitiesList items={activities} />
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <p className="mb-2">Activity data not available yet</p>
                  <p className="text-xs">
                    This token may be too new or not indexed by data providers.
                  </p>
                  <p className="text-xs mt-3">
                    View transactions on{" "}
                    <a
                      href={getChain(tokenDetails.chainId ?? 8453).explorerTokenUrl(tokenDetails.contractAddress)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline"
                    >
                      {getChain(tokenDetails.chainId ?? 8453).viemChain.blockExplorers?.default?.name ?? "Explorer"}
                    </a>
                  </p>
                </div>
              ))}

            {activeTab === "holders" &&
              (holderData && holderData.holders.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs text-muted-foreground mb-3">
                    {holderData.totalHolders} holders • Top 10:{" "}
                    {holderData.top10HoldersPercentage}%
                  </div>
                  {holderData.holders.map((holder, idx) => (
                    <div
                      key={holder.address}
                      className="flex items-center justify-between py-2 border-b border-bg-tertiary last:border-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs text-muted-foreground w-5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <a
                              href={getChain(tokenDetails.chainId ?? 8453).explorerAddressUrl(holder.address)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-primary hover:underline truncate max-w-[120px]"
                            >
                              {holder.label ||
                                `${holder.address.slice(
                                  0,
                                  6,
                                )}...${holder.address.slice(-4)}`}
                            </a>
                            {holder.isVault && (
                              <span className="px-1.5 py-0.5 bg-yellow-500/20 text-yellow-400 text-[10px] rounded-full">
                                Vault
                              </span>
                            )}
                            {holder.isContract && !holder.isVault && (
                              <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-400 text-[10px] rounded-full">
                                Contract
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-medium">
                          {holder.percentage.toFixed(2)}%
                        </div>
                      </div>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground mt-4 text-center">
                    View all on{" "}
                    <a
                      href={`${getChain(tokenDetails.chainId ?? 8453).explorerTokenUrl(tokenDetails.contractAddress)}#balances`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline"
                    >
                      {getChain(tokenDetails.chainId ?? 8453).viemChain.blockExplorers?.default?.name ?? "Explorer"}
                    </a>
                  </p>
                </div>
              ) : activitiesLoading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No holder data available</p>
                  <p className="text-xs mt-2">
                    View on{" "}
                    <a
                      href={`${getChain(tokenDetails.chainId ?? 8453).explorerTokenUrl(tokenDetails.contractAddress)}#balances`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline"
                    >
                      {getChain(tokenDetails.chainId ?? 8453).viemChain.blockExplorers?.default?.name ?? "Explorer"}
                    </a>
                  </p>
                </div>
              ))}

            {activeTab === "details" && (
              <div className="min-w-0">
                <DetailsList details={buildDetailsFromToken(tokenDetails)} />
              </div>
            )}

            {activeTab === "tokenomics" && (
              <div className="min-w-0">
                <TokenomicsList
                  tokenomics={buildTokenomicsFromToken(
                    tokenDetails,
                    dexData,
                    vaultData,
                    holderData,
                    devBuyData,
                  )}
                />
              </div>
            )}

            <div className="h-20" />
          </div>
        </div>
      </div>

      {/* Sticky CTA */}
      <div className="sticky bottom-0 pt-6 backdrop-blur-lg bg-background">
        <CTAButton
          className="w-full font-body truncate"
          tokenInfo={tokenInfo}
          providerMode="context"
        >
          Trade
        </CTAButton>
      </div>
    </div>
  );
}
