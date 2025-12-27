"use client";

import { CardData } from "@/types/card";
import { useState } from "react";
import { useTokenData } from "@/hooks/useTokenData";
import CTAButton from "./CTAButton";
import clsx from "clsx";
import { IoGlobeOutline } from "react-icons/io5";
import { FaDiscord, FaXTwitter, FaTelegram } from "react-icons/fa6";
import { SiFarcaster } from "react-icons/si";
import ActivitiesList from "./ActivitiesList";
import HoldersList from "./HoldersList";
import DetailsList from "./DetailsList";
import TokenomicsList from "./TokenomicsList";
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
}

interface CoinDetailsPageProps {
  data: CardData;
  tokenDetails: TokenDetails;
}

// Helper to build Details from token data
function buildDetailsFromToken(token: TokenDetails): Details {
  const chainName = token.chainId === 8453 ? "Base" : token.chainId === 10143 ? "Monad" : "Unknown";
  const deployedDate = new Date(token.deployedAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  return {
    interface: "Clanker",
    platform: chainName,
    contractAddress: token.contractAddress,
    creator: token.user?.username ?? `${token.contractAddress.slice(0, 6)}...${token.contractAddress.slice(-4)}`,
    adminAddress: token.contractAddress, // Admin is typically the contract
    created: deployedDate,
    castHash: token.poolAddress.slice(0, 20) + "...",
  };
}

// Helper to build Tokenomics from token data
function buildTokenomicsFromToken(token: TokenDetails, dexData?: { liquidity?: { usd?: number }; fdv?: number; marketCap?: number } | null): Tokenomics {
  // Format supply (remove trailing zeros from wei)
  const supplyNum = BigInt(token.supply);
  const supplyFormatted = (Number(supplyNum) / 1e18).toLocaleString();
  
  const startingMcap = token.startingMarketCap 
    ? `${token.startingMarketCap.toFixed(2)} ETH`
    : "—";

  // Use DexScreener liquidity if available
  const liquidityUsd = dexData?.liquidity?.usd;
  const liquidityDisplay = liquidityUsd 
    ? `$${liquidityUsd >= 1000 ? (liquidityUsd / 1000).toFixed(1) + "k" : liquidityUsd.toFixed(0)}`
    : "—";

  return {
    devBuy: "0%", // Clanker tokens typically have no dev allocation
    vaulted: liquidityDisplay, // Show actual liquidity
    unlockDate: "Locked", // LP is permanently locked
    fullyVested: "N/A",
    holders: 0, // Would need separate API call
    top10Holders: "—", // Would need separate API call
    warnings: {
      status: "ok",
      label: "Liquidity locked",
    },
    startingMarketCap: startingMcap,
  };
}

export default function CoinDetailsPage({ data, tokenDetails }: CoinDetailsPageProps) {
  const [activeTab, setActiveTab] = useState<
    "activity" | "holders" | "details" | "tokenomics"
  >("activity");

  // Fetch live activity data from DexScreener/GeckoTerminal
  const { activities, dexData, loading: activitiesLoading } = useTokenData(
    tokenDetails.contractAddress,
    tokenDetails.poolAddress,
    tokenDetails.chainId
  );

  // Token info for swap modal
  const tokenInfo = {
    address: tokenDetails.contractAddress,
    symbol: tokenDetails.symbol || data.symbol || "TOKEN",
    name: data.appName,
    imageUrl: data.tokenImage,
    poolAddress: tokenDetails.poolAddress,
  };

  return (
    <div>
      <div className="rounded-[2.5rem] border overflow-hidden">
        <div className="h-full flex flex-col bg-bg text-text rounded-2xl p-6">
          {/* Header */}
          <div className="mb-5 min-w-0">
            <h1 className="text-3xl font-title leading-tight break-words">
              {data.appName}
            </h1>

            <div className="flex items-center gap-2 mt-1 ml-1 min-w-0">
              <span className="text-sm text-text-muted truncate max-w-[160px]">
                by {data.authorHandle}
              </span>

              <button className="w-7 h-7 flex items-center justify-center rounded-full bg-bg-tertiary hover:bg-bg-secondary flex-shrink-0">
                <IoGlobeOutline />
              </button>

              <button className="w-7 h-7 flex items-center justify-center rounded-full bg-bg-tertiary hover:bg-bg-secondary flex-shrink-0">
                <FaDiscord />
              </button>

              <button className="w-7 h-7 flex items-center justify-center rounded-full bg-bg-tertiary hover:bg-bg-secondary flex-shrink-0">
                <FaXTwitter />
              </button>
            </div>
          </div>

          {/* Description */}
          <p className="text-sm text-text-subtle mt-1 mb-6 break-words line-clamp-3">
            {data.description}
          </p>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-4 lg:mb-10">
            {data.stats
              .filter((stat) => stat.id !== "eth")
              .map((stat) => (
                <div key={stat.id} className="rounded-md p-3 bg-white/3 min-w-0 overflow-hidden">
                  <div className="text-xs text-text-muted mb-1 truncate">
                    {stat.label}
                  </div>
                  <div
                    className={clsx(
                      "text-base font-semibold truncate",
                      stat.id === "24h△"
                        ? parseFloat(stat.value) >= 0
                          ? "text-primary"
                          : "text-negative"
                        : "text-text"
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
            <nav className="flex gap-2 overflow-x-auto whitespace-nowrap border-b border-bg-tertiary pb-3 scrollbar-hide">
              {[
                { key: "activity", label: "Activity" },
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
                      "flex-shrink-0 py-1 px-5 text-sm font-medium transition rounded-full truncate max-w-[140px]",
                      active
                        ? "text-bg bg-primary border border-primary"
                        : "text-text-muted hover:text-text"
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-auto pr-2 text-sm text-text-muted break-words">
            {activeTab === "activity" && (
              activitiesLoading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
                </div>
              ) : activities.length > 0 ? (
                <ActivitiesList items={activities} />
              ) : (
                <div className="text-center py-8 text-text-muted">
                  <p className="mb-2">Activity data not available yet</p>
                  <p className="text-xs">This token may be too new or not indexed by data providers.</p>
                  <p className="text-xs mt-3">View transactions on <a href={`https://basescan.org/token/${tokenDetails.contractAddress}`} target="_blank" rel="noopener noreferrer" className="text-primary underline">Basescan</a></p>
                </div>
              )
            )}

            {activeTab === "holders" && (
              <div className="text-center py-8 text-text-muted">
                <p>Holder data coming soon</p>
                <p className="text-xs mt-2">View on <a href={`https://basescan.org/token/${tokenDetails.contractAddress}#balances`} target="_blank" rel="noopener noreferrer" className="text-primary underline">Basescan</a></p>
              </div>
            )}

            {activeTab === "details" && (
              <div className="min-w-0">
                <DetailsList details={buildDetailsFromToken(tokenDetails)} />
              </div>
            )}

            {activeTab === "tokenomics" && (
              <div className="min-w-0">
                <TokenomicsList tokenomics={buildTokenomicsFromToken(tokenDetails, dexData)} />
              </div>
            )}

            <div className="h-20" />
          </div>
        </div>
      </div>

      {/* Sticky CTA */}
      <div className="sticky bottom-0 pt-6 backdrop-blur-lg bg-bg">
        <CTAButton className="w-full font-body truncate" tokenInfo={tokenInfo}>
          Trade
        </CTAButton>
      </div>
    </div>
  );
}
