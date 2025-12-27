"use client";

import { useState, useEffect } from "react";
import type { Activity } from "@/types/activity";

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

interface TokenDataResult {
  activities: Activity[];
  dexData: DexScreenerData | null;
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

        const res = await fetch(`/api/token-data?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to fetch token data");

        const data = await res.json();

        if (!cancelled) {
          // Transform trades to activities
          if (data.trades && Array.isArray(data.trades) && data.trades.length > 0) {
            const transformedActivities: Activity[] = data.trades.map(
              (trade: Trade, index: number) => ({
                id: trade.txHash || String(index),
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

  return { activities, dexData, loading, error };
}
