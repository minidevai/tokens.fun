import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { withDbRetry } from "@/lib/db-retry";

/**
 * GET /api/cron/refresh-market-data
 * Batch-fetches market data from DexScreener for all active tokens
 * and caches it in the DB for fast leaderboard sorting.
 * Protected by CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tokens = await withDbRetry(() =>
      db
        .select({
          id: deployedTokens.id,
          tokenAddress: deployedTokens.tokenAddress,
        })
        .from(deployedTokens)
        .where(eq(deployedTokens.isActive, true)),
    );

    if (tokens.length === 0) {
      return NextResponse.json({ success: true, updated: 0, total: 0 });
    }

    console.log(`[RefreshMarketData] Refreshing ${tokens.length} tokens`);

    let updated = 0;
    const batchSize = 30;

    for (let i = 0; i < tokens.length; i += batchSize) {
      const batch = tokens.slice(i, i + batchSize);
      const addresses = batch.map((t) => t.tokenAddress).join(",");

      try {
        const res = await fetch(
          `https://api.dexscreener.com/latest/dex/tokens/${addresses}`,
          { cache: "no-store", signal: AbortSignal.timeout(15_000) },
        );

        if (!res.ok) {
          console.error(`[RefreshMarketData] DexScreener returned ${res.status} for batch ${i / batchSize + 1}`);
          continue;
        }

        const data = (await res.json()) as {
          pairs?: {
            chainId: string;
            baseToken?: { address?: string };
            priceUsd?: string;
            marketCap?: number;
            volume?: { h24?: number };
            priceChange?: { h24?: number };
            liquidity?: { usd?: number };
          }[];
        };

        // Build map: tokenAddress (lowercase) -> best Base pair (highest liquidity)
        type Pair = NonNullable<typeof data.pairs>[number];
        const pairMap = new Map<string, Pair>();
        for (const pair of data.pairs || []) {
          if (pair.chainId !== "base") continue;
          const addr = pair.baseToken?.address?.toLowerCase();
          if (!addr) continue;
          const existing = pairMap.get(addr);
          if (
            !existing ||
            (pair.liquidity?.usd || 0) > (existing.liquidity?.usd || 0)
          ) {
            pairMap.set(addr, pair);
          }
        }

        // Update each token in this batch
        for (const token of batch) {
          const pair = pairMap.get(token.tokenAddress.toLowerCase());
          await withDbRetry(() =>
            db
              .update(deployedTokens)
              .set({
                cachedPriceUsd: pair?.priceUsd || "0",
                cachedMarketCap: String(pair?.marketCap || 0),
                cachedVolume24h: String(pair?.volume?.h24 || 0),
                cachedPriceChange24h: String(pair?.priceChange?.h24 || 0),
                cachedLiquidityUsd: String(pair?.liquidity?.usd || 0),
                marketDataUpdatedAt: new Date(),
              })
              .where(eq(deployedTokens.id, token.id)),
          );
          updated++;
        }
      } catch (err) {
        console.error(`[RefreshMarketData] Batch ${i / batchSize + 1} error:`, err);
      }

      // Rate limit pause between batches
      if (i + batchSize < tokens.length) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    console.log(`[RefreshMarketData] Done: ${updated}/${tokens.length} updated`);
    return NextResponse.json({ success: true, updated, total: tokens.length });
  } catch (error) {
    console.error("[RefreshMarketData] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed" },
      { status: 500 },
    );
  }
}
