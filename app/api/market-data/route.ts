import { NextRequest, NextResponse } from "next/server";

interface DexScreenerPair {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: {
    address: string;
    name: string;
    symbol: string;
  };
  quoteToken: {
    address: string;
    name: string;
    symbol: string;
  };
  priceNative: string;
  priceUsd: string;
  txns: {
    m5: { buys: number; sells: number };
    h1: { buys: number; sells: number };
    h6: { buys: number; sells: number };
    h24: { buys: number; sells: number };
  };
  volume: {
    m5: number;
    h1: number;
    h6: number;
    h24: number;
  };
  priceChange: {
    m5: number;
    h1: number;
    h6: number;
    h24: number;
  };
  liquidity: {
    usd: number;
    base: number;
    quote: number;
  };
  fdv: number;
  marketCap: number;
}

interface DexScreenerResponse {
  schemaVersion: string;
  pairs: DexScreenerPair[] | null;
}

// Cache for market data (10 minutes)
const marketDataCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_DURATION_MS = 10 * 60 * 1000; // 10 minutes

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tokenAddress = searchParams.get("tokenAddress");
    const live = searchParams.get("live") === "true"; // Skip cache for live data

    if (!tokenAddress) {
      return NextResponse.json(
        { error: "tokenAddress is required" },
        { status: 400 }
      );
    }

    const normalizedAddress = tokenAddress.toLowerCase();

    // Check cache (unless live mode requested)
    if (!live) {
      const cached = marketDataCache.get(normalizedAddress);
      if (cached && Date.now() - cached.timestamp < CACHE_DURATION_MS) {
        return NextResponse.json({
          success: true,
          cached: true,
          data: cached.data,
        });
      }
    }

    // Fetch from DexScreener API
    const response = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${tokenAddress}`,
      {
        headers: {
          "Accept": "application/json",
        },
        // Don't cache at fetch level since we handle caching ourselves
        cache: "no-store",
      }
    );

    if (!response.ok) {
      console.error("DexScreener API error:", response.status);
      return NextResponse.json(
        { error: "Failed to fetch market data from DexScreener" },
        { status: response.status }
      );
    }

    const dexData: DexScreenerResponse = await response.json();

    // Find the best pair (highest liquidity on Base chain)
    const basePairs = dexData.pairs?.filter((p) => p.chainId === "base") || [];
    const bestPair = basePairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];

    if (!bestPair) {
      // Token not found on DexScreener or no pairs on Base
      const emptyData = {
        found: false,
        priceUsd: null,
        priceNative: null,
        marketCap: null,
        fdv: null,
        liquidity: null,
        volume: { h1: 0, h6: 0, h24: 0 },
        priceChange: { h1: 0, h6: 0, h24: 0 },
        txns: { h1: { buys: 0, sells: 0 }, h6: { buys: 0, sells: 0 }, h24: { buys: 0, sells: 0 } },
        pairAddress: null,
        dexUrl: null,
      };

      // Cache empty result too (to avoid hammering API)
      marketDataCache.set(normalizedAddress, { data: emptyData, timestamp: Date.now() });

      return NextResponse.json({
        success: true,
        cached: false,
        data: emptyData,
      });
    }

    // Format the response
    const marketData = {
      found: true,
      priceUsd: bestPair.priceUsd,
      priceNative: bestPair.priceNative,
      marketCap: bestPair.marketCap || null,
      fdv: bestPair.fdv || null,
      liquidity: bestPair.liquidity?.usd || null,
      volume: {
        h1: bestPair.volume?.h1 || 0,
        h6: bestPair.volume?.h6 || 0,
        h24: bestPair.volume?.h24 || 0,
      },
      priceChange: {
        h1: bestPair.priceChange?.h1 || 0,
        h6: bestPair.priceChange?.h6 || 0,
        h24: bestPair.priceChange?.h24 || 0,
      },
      txns: {
        h1: bestPair.txns?.h1 || { buys: 0, sells: 0 },
        h6: bestPair.txns?.h6 || { buys: 0, sells: 0 },
        h24: bestPair.txns?.h24 || { buys: 0, sells: 0 },
      },
      pairAddress: bestPair.pairAddress,
      dexUrl: bestPair.url,
      dexId: bestPair.dexId,
      baseToken: bestPair.baseToken,
      quoteToken: bestPair.quoteToken,
    };

    // Update cache
    marketDataCache.set(normalizedAddress, { data: marketData, timestamp: Date.now() });

    return NextResponse.json({
      success: true,
      cached: false,
      data: marketData,
    });
  } catch (error) {
    console.error("Failed to fetch market data:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch market data",
      },
      { status: 500 }
    );
  }
}
