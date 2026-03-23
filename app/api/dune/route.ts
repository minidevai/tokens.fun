import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, isNotNull } from "drizzle-orm";

const DUNE_API_KEY = process.env.DUNE_API_KEY;

/**
 * GET /api/dune?tokenAddress=0x...
 * Returns cached Dune revenue data for a token.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tokenAddress = searchParams.get("tokenAddress");

    if (!tokenAddress) {
      return NextResponse.json(
        { error: "tokenAddress parameter is required" },
        { status: 400 }
      );
    }

    const tokens = await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        duneRevenueCached: deployedTokens.duneRevenueCached,
        duneLastFetchedAt: deployedTokens.duneLastFetchedAt,
        duneQueryIds: deployedTokens.duneQueryIds,
        duneRevenueColumn: deployedTokens.duneRevenueColumn,
      })
      .from(deployedTokens)
      .where(eq(deployedTokens.tokenAddress, tokenAddress))
      .limit(1);

    if (tokens.length === 0) {
      return NextResponse.json({ error: "Token not found" }, { status: 404 });
    }

    const token = tokens[0];

    return NextResponse.json({
      success: true,
      data: {
        tokenAddress: token.tokenAddress,
        revenue: token.duneRevenueCached ? parseFloat(token.duneRevenueCached) : null,
        lastFetchedAt: token.duneLastFetchedAt,
        hasQueries: !!token.duneQueryIds?.length,
      },
    });
  } catch (error) {
    console.error("Failed to fetch Dune data:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch Dune data" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/dune
 * Refreshes Dune revenue data for all tokens with query IDs.
 * Used by the cron job.
 */
export async function POST(request: NextRequest) {
  try {
    // Simple auth check via header
    const authHeader = request.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!DUNE_API_KEY) {
      return NextResponse.json(
        { error: "DUNE_API_KEY not configured" },
        { status: 500 }
      );
    }

    // Get all tokens with Dune query IDs
    const tokensWithDune = await db
      .select({
        id: deployedTokens.id,
        tokenAddress: deployedTokens.tokenAddress,
        duneQueryIds: deployedTokens.duneQueryIds,
        duneRevenueColumn: deployedTokens.duneRevenueColumn,
      })
      .from(deployedTokens)
      .where(isNotNull(deployedTokens.duneQueryIds));

    let refreshed = 0;
    let failed = 0;

    for (const token of tokensWithDune) {
      if (!token.duneQueryIds?.length) continue;

      try {
        let totalRevenue = 0;

        for (const queryId of token.duneQueryIds) {
          const duneRes = await fetch(
            `https://api.dune.com/api/v1/query/${queryId}/results`,
            {
              headers: { "X-Dune-API-Key": DUNE_API_KEY },
            }
          );

          if (!duneRes.ok) {
            console.error(`Dune API error for query ${queryId}:`, duneRes.status);
            continue;
          }

          const duneData = await duneRes.json();
          const rows = duneData?.result?.rows;
          if (rows && rows.length > 0) {
            const col = token.duneRevenueColumn;
            for (const row of rows) {
              const val = col ? row[col] : 0;
              totalRevenue += Number(val) || 0;
            }
          }
        }

        await db
          .update(deployedTokens)
          .set({
            duneRevenueCached: String(totalRevenue),
            duneLastFetchedAt: new Date(),
          })
          .where(eq(deployedTokens.id, token.id));

        refreshed++;
      } catch (err) {
        console.error(`Failed to refresh Dune data for ${token.tokenAddress}:`, err);
        failed++;
      }
    }

    return NextResponse.json({
      success: true,
      refreshed,
      failed,
      total: tokensWithDune.length,
    });
  } catch (error) {
    console.error("Dune refresh failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Dune refresh failed" },
      { status: 500 }
    );
  }
}
