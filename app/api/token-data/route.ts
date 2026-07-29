import { NextRequest, NextResponse } from "next/server";
import { getChain, isSupportedChain } from "@/lib/chains/registry";
import { fetchBlockscoutActivity } from "@/lib/server/blockscoutActivity";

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

  // GeckoTerminal network slug per chain (Base → "base", Robinhood → "robinhood").
  // Reads from the registry so a new chain doesn't silently fall back to Base.
  const chainNum = Number(chainId);
  const chain = isSupportedChain(chainNum) ? getChain(chainNum) : null;
  const network = chain
    ? chain.geckoTerminalSlug
    : chainId === "10143"
      ? "monad"
      : "base";
  // GeckoTerminal indexes Robinhood price/OHLCV but returns an EMPTY /trades feed,
  // so on chains with a Blockscout API (Robinhood) we source Activity from
  // Blockscout token transfers instead. Base keeps the GeckoTerminal trades feed.
  const useBlockscoutActivity = !!chain?.blockscoutApiBase;

  try {
    const result: Record<string, unknown> = {};

    // Fetch all data sources in parallel for maximum speed
    const fetchPromises: Promise<any>[] = [];
    
    if (dataType === "all" || dataType === "info") {
      fetchPromises.push(
        fetchDexScreenerData(contractAddress),
        fetchGeckoTokenInfo(contractAddress, network)
      );
    }
    
    if (dataType === "all" || dataType === "trades") {
      // Only fetch GeckoTerminal trades on chains it actually serves them for.
      if (poolAddress && !useBlockscoutActivity) {
        fetchPromises.push(fetchGeckoTrades(poolAddress, network));
      }
    }

    // Wait for all fetches to complete in parallel
    const results = await Promise.allSettled(fetchPromises);
    
    let dexDataIndex = 0;
    let geckoInfoIndex = 1;
    let tradesIndex = 2;
    
    // Adjust indices based on what was fetched
    if (dataType === "trades") {
      dexDataIndex = -1;
      geckoInfoIndex = -1;
      tradesIndex = 0;
    }

    // Process DexScreener data
    if (dexDataIndex >= 0 && results[dexDataIndex]?.status === "fulfilled") {
      const dexData = (results[dexDataIndex] as PromiseFulfilledResult<any>).value;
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

    // Process GeckoTerminal info
    if (geckoInfoIndex >= 0 && results[geckoInfoIndex]?.status === "fulfilled") {
      const geckoInfo = (results[geckoInfoIndex] as PromiseFulfilledResult<any>).value;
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

    // Process trades
    if (tradesIndex >= 0 && poolAddress && results[tradesIndex]?.status === "fulfilled") {
      const tradesData = (results[tradesIndex] as PromiseFulfilledResult<any>).value;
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
          type: trade.attributes.kind,
          volumeUsd: trade.attributes.volume_in_usd,
          tokenAmount: trade.attributes.from_token_amount,
          ethAmount: trade.attributes.to_token_amount,
          priceUsd: trade.attributes.price_from_in_usd,
          timestamp: trade.attributes.block_timestamp,
        }));
      } else {
        // No trades found, set empty array
        result.trades = [];
      }
    } else if ((dataType === "all" || dataType === "trades") && !result.trades) {
      // If trades weren't fetched or failed, set empty array
      result.trades = [];
    }

    // Robinhood (and any Blockscout chain): source Activity from Blockscout token
    // transfers, priced with the GeckoTerminal/DexScreener USD price we already
    // fetched. Only when trades are requested.
    if (
      useBlockscoutActivity &&
      chain?.blockscoutApiBase &&
      (dataType === "all" || dataType === "trades")
    ) {
      const geckoPrice = parseFloat(
        (result.geckoTerminal as { priceUsd?: string })?.priceUsd ?? "",
      );
      const dexPrice = parseFloat(
        (result.dexscreener as { priceUsd?: string })?.priceUsd ?? "",
      );
      const priceUsd = Number.isFinite(geckoPrice)
        ? geckoPrice
        : Number.isFinite(dexPrice)
          ? dexPrice
          : null;
      result.trades = await fetchBlockscoutActivity(
        contractAddress,
        chain.blockscoutApiBase,
        priceUsd,
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch token data:", error);
    return NextResponse.json({ error: "Failed to fetch token data" }, { status: 500 });
  }
}
