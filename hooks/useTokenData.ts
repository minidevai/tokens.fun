"use client";

import { useState, useEffect } from "react";
import type { Activity } from "@/types/activity";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

interface Trade {
  txHash: string;
  from: string;
  type: "buy" | "sell";
  volumeUsd: string;
  tokenAmount: string;
  ethAmount: string;
  priceUsd: string;
  timestamp: string;
}

interface DexScreenerData {
  priceUsd: string;
  priceChange: {
    h1?: number;
    h6?: number;
    h24?: number;
  };
  volume: {
    h24?: number;
    h6?: number;
    h1?: number;
  };
  txns: {
    h24?: { buys: number; sells: number };
    h6?: { buys: number; sells: number };
    h1?: { buys: number; sells: number };
  };
  liquidity: {
    usd?: number;
  };
  fdv: number;
  marketCap: number;
}

export interface VaultData {
  hasVault: boolean;
  admin?: string;
  totalAmount?: string;
  claimedAmount?: string;
  remainingLocked?: string;
  availableToClaim?: string;
  lockupEnd?: number;
  vestingEnd?: number;
  isLocked?: boolean;
  isVesting?: boolean;
  isFullyVested?: boolean;
  vaultedPercentage?: string;
  totalSupply?: string;
  decimals?: number;
}

export interface HolderInfo {
  address: string;
  balance: string;
  percentage: number;
  isContract: boolean;
  label: string | null;
  isVault: boolean;
}

export interface HolderData {
  totalHolders: number;
  totalSupply: string;
  hasVault: boolean;
  vaultPercentage: number;
  vaultBalance: string;
  top10HoldersPercentage: string;
  holders: HolderInfo[];
}

export interface DevBuyData {
  devBuyEth: number | null;
  devBuyWei: string | null;
  txHash?: string;
}

interface TokenDataResult {
  activities: Activity[];
  dexData: DexScreenerData | null;
  vaultData: VaultData | null;
  holderData: HolderData | null;
  devBuyData: DevBuyData | null;
  loading: boolean;
  error: Error | null;
}

function formatTimeAgo(timestamp: string): string {
  const now = new Date();
  const time = new Date(timestamp);
  const diffMs = now.getTime() - time.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays > 0) return `${diffDays}d`;
  if (diffHours > 0) return `${diffHours}h`;
  if (diffMins > 0) return `${diffMins}m`;
  return "now";
}

function formatTokenAmount(amount: string): string {
  const num = parseFloat(amount);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toFixed(2);
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function useTokenData(
  contractAddress: string,
  poolAddress: string,
  chainId: number
): TokenDataResult {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [dexData, setDexData] = useState<DexScreenerData | null>(null);
  const [vaultData, setVaultData] = useState<VaultData | null>(null);
  const [holderData, setHolderData] = useState<HolderData | null>(null);
  const [devBuyData, setDevBuyData] = useState<DevBuyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!contractAddress || !poolAddress) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchData() {
      try {
        setLoading(true);
        const params = new URLSearchParams({
          contractAddress,
          poolAddress,
          chainId: String(chainId),
          type: "all",
        });

        // Fetch token data, vault info, holder data, and dev buy in parallel.
        // Each fetch has a hard timeout and swallows its own error, so a single
        // slow or HANGING route (e.g. a stalled RPC read) can never freeze the
        // whole batch — that infinite hang is why the Activity + Holders tabs
        // buffered forever. Every section resolves independently within the
        // timeout; a failed one just renders empty.
        const TIMEOUT_MS = 12_000;
        const [tokenDataRes, vaultInfoRes, holderRes, devBuyRes] = await Promise.all([
          fetchWithTimeout(`/api/token-data?${params.toString()}`, { timeoutMs: TIMEOUT_MS }).catch(() => null),
          fetchWithTimeout(`/api/vault-info?tokenAddress=${contractAddress}&chainId=${chainId}`, { timeoutMs: TIMEOUT_MS }).catch(() => null),
          fetchWithTimeout(`/api/holders?tokenAddress=${contractAddress}&chainId=${chainId}`, { timeoutMs: TIMEOUT_MS }).catch(() => null),
          fetchWithTimeout(`/api/dev-buy?tokenAddress=${contractAddress}`, { timeoutMs: TIMEOUT_MS }).catch(() => null),
        ]);

        // A failed token-data fetch no longer blanks the other sections.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data: any = tokenDataRes && tokenDataRes.ok
          ? await tokenDataRes.json().catch(() => ({}))
          : {};
        
        // Parse vault info (don't fail if this errors)
        let vaultInfo: VaultData | null = null;
        try {
          if (vaultInfoRes && vaultInfoRes.ok) {
            const vaultJson = await vaultInfoRes.json();
            if (vaultJson.success && vaultJson.hasVault) {
              vaultInfo = { hasVault: true, ...vaultJson.data };
            } else {
              vaultInfo = { hasVault: false };
            }
          }
        } catch (vaultError) {
          console.warn("Failed to fetch vault info:", vaultError);
          vaultInfo = { hasVault: false };
        }

        // Parse holder data (don't fail if this errors)
        let holders: HolderData | null = null;
        try {
          if (holderRes && holderRes.ok) {
            const holderJson = await holderRes.json();
            if (holderJson.success) {
              holders = holderJson.data;
            }
          }
        } catch (holderError) {
          console.warn("Failed to fetch holder data:", holderError);
        }

        // Parse dev buy data (don't fail if this errors)
        let devBuy: DevBuyData | null = null;
        try {
          if (devBuyRes && devBuyRes.ok) {
            const devBuyJson = await devBuyRes.json();
            if (devBuyJson.success) {
              devBuy = devBuyJson.data;
            }
          }
        } catch (devBuyError) {
          console.warn("Failed to fetch dev buy data:", devBuyError);
        }

        if (!cancelled) {
          // Transform trades to activities
          if (data.trades && Array.isArray(data.trades) && data.trades.length > 0) {
            const transformedActivities: Activity[] = data.trades.map(
              (trade: Trade, index: number) => ({
                id: `${trade.txHash || 'tx'}-${index}`, // Ensure unique key even with duplicate txHash
                user: shortenAddress(trade.from),
                status: trade.type as "buy" | "sell",
                amountShort: formatTokenAmount(trade.tokenAmount),
                price: `$${parseFloat(trade.volumeUsd).toFixed(2)}`,
                timeAgo: formatTimeAgo(trade.timestamp),
              })
            );
            setActivities(transformedActivities);
          } else {
            // No trades available - set empty array
            setActivities([]);
            console.log("No activity data available for token:", contractAddress);
          }

          // Set DexScreener data
          if (data.dexscreener) {
            setDexData(data.dexscreener);
          }

          // Set vault data
          setVaultData(vaultInfo);

          // Set holder data
          setHolderData(holders);

          // Set dev buy data
          setDevBuyData(devBuy);

          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error("Failed to fetch"));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchData();

    // Refresh every 30 seconds
    const interval = setInterval(fetchData, 30000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [contractAddress, poolAddress, chainId]);

  return { activities, dexData, vaultData, holderData, devBuyData, loading, error };
}
