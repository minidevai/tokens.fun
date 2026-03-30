import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { refreshPerTokenQueries } from "@/lib/dune-refresh";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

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
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const provided = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!cronSecret || !provided || !timingSafeCompare(provided, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await refreshPerTokenQueries();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Dune refresh failed" },
      { status: 500 }
    );
  }
}
