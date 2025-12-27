import { NextRequest, NextResponse } from "next/server";

// Fetch token data from DexScreener
async function fetchDexScreenerData(contractAddress: string) {
  const res = await fetch(
    `https://api.dexscreener.com/latest/dex/tokens/${contractAddress}`,
    { next: { revalidate: 30 } }
  );
  if (!res.ok) return null;
  return res.json();
}

// Fetch trades from GeckoTerminal
async function fetchGeckoTrades(poolAddress: string, network = "base") {
  const res = await fetch(
    `https://api.geckoterminal.com/api/v2/networks/${network}/pools/${poolAddress}/trades`,
    { next: { revalidate: 30 } }
  );
  if (!res.ok) return null;
  return res.json();
}

// Fetch token info from GeckoTerminal
async function fetchGeckoTokenInfo(contractAddress: string, network = "base") {
  const res = await fetch(
    `https://api.geckoterminal.com/api/v2/networks/${network}/tokens/${contractAddress}`,
    { next: { revalidate: 60 } }
  );
  if (!res.ok) return null;
  return res.json();
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const contractAddress = searchParams.get("contractAddress");
  const poolAddress = searchParams.get("poolAddress");
  const chainId = searchParams.get("chainId") ?? "8453";
  const dataType = searchParams.get("type"); // "trades" | "info" | "all"

  if (!contractAddress) {
    return NextResponse.json({ error: "contractAddress required" }, { status: 400 });
  }

  const network = chainId === "8453" ? "base" : chainId === "10143" ? "monad" : "base";

  try {
    const result: Record<string, unknown> = {};

    // Fetch DexScreener data (has txns, volume, price changes)
    if (dataType === "all" || dataType === "info") {
      const dexData = await fetchDexScreenerData(contractAddress);
      if (dexData?.pairs?.[0]) {
        const pair = dexData.pairs[0];
        result.dexscreener = {
          priceUsd: pair.priceUsd,
          priceChange: pair.priceChange,
          volume: pair.volume,
          txns: pair.txns,
          liquidity: pair.liquidity,
          fdv: pair.fdv,
          marketCap: pair.marketCap,
          pairAddress: pair.pairAddress,
          info: pair.info,
        };
      }
    }

    // Fetch GeckoTerminal token info
    if (dataType === "all" || dataType === "info") {
      const geckoInfo = await fetchGeckoTokenInfo(contractAddress, network);
      if (geckoInfo?.data?.attributes) {
        const attrs = geckoInfo.data.attributes;
        result.geckoTerminal = {
          priceUsd: attrs.price_usd,
          fdvUsd: attrs.fdv_usd,
          marketCapUsd: attrs.market_cap_usd,
          totalSupply: attrs.total_supply,
          volume24h: attrs.volume_usd?.h24,
        };
      }
    }

    // Fetch trades/activity
    if (dataType === "all" || dataType === "trades") {
      let tradesFound = false;
      
      // Try GeckoTerminal first if poolAddress is provided
      if (poolAddress) {
        try {
          const tradesData = await fetchGeckoTrades(poolAddress, network);
          if (tradesData?.data && tradesData.data.length > 0) {
            result.trades = tradesData.data.slice(0, 20).map((trade: {
              attributes: {
                tx_hash: string;
                tx_from_address: string;
                kind: string;
                volume_in_usd: string;
                from_token_amount: string;
                to_token_amount: string;
                price_from_in_usd: string;
                block_timestamp: string;
              };
            }) => ({
              txHash: trade.attributes.tx_hash,
              from: trade.attributes.tx_from_address,
              type: trade.attributes.kind, // "buy" or "sell"
              volumeUsd: trade.attributes.volume_in_usd,
              tokenAmount: trade.attributes.from_token_amount,
              ethAmount: trade.attributes.to_token_amount,
              priceUsd: trade.attributes.price_from_in_usd,
              timestamp: trade.attributes.block_timestamp,
            }));
            tradesFound = true;
          }
        } catch (error) {
          console.error("GeckoTerminal trades fetch failed:", error);
        }
      }
      
      // Fallback: Try to get transaction data from DexScreener
      if (!tradesFound) {
        try {
          const dexData = await fetchDexScreenerData(contractAddress);
          if (dexData?.pairs?.[0]) {
            const pair = dexData.pairs[0];
            // DexScreener doesn't provide individual trades, but we can show transaction counts
            // Set empty trades array so UI knows we tried but found none
            result.trades = [];
            result.txnCounts = pair.txns; // Store txn counts for reference
          }
        } catch (error) {
          console.error("DexScreener fallback failed:", error);
        }
      }
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch token data:", error);
    return NextResponse.json({ error: "Failed to fetch token data" }, { status: 500 });
  }
}
