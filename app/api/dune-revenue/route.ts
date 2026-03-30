import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { fetchDuneResults, getRevenueByWallet } from "@/lib/dune-revenue";
import { refreshMasterQuery } from "@/lib/dune-refresh";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

/**
 * GET /api/dune-revenue?wallet=0x...
 * Returns revenue data for a specific token owner wallet from the master Dune query.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const wallet = searchParams.get("wallet");

    if (!wallet) {
      return NextResponse.json(
        { error: "wallet parameter is required" },
        { status: 400 }
      );
    }

    const rows = await fetchDuneResults();
    const walletLower = wallet.toLowerCase();

    // Filter rows matching the wallet and sum revenue
    let totalRevenue = 0;
    let launchpadRevenue = 0;
    let tokenOwnerRevenue = 0;

    for (const row of rows) {
      if (
        row.token_owner_wallet &&
        row.token_owner_wallet.toLowerCase() === walletLower
      ) {
        totalRevenue += Number(row.total_revenue_usd) || 0;
        launchpadRevenue += Number(row.launchpad_revenue_usd) || 0;
        tokenOwnerRevenue += Number(row.token_owner_revenue_usd) || 0;
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        totalRevenue,
        launchpadRevenue,
        tokenOwnerRevenue,
      },
    });
  } catch (error) {
    console.error("Failed to fetch Dune revenue:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch Dune revenue" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/dune-revenue
 * Batch refresh: fetches all Dune master query results and updates
 * duneRevenueCached for tokens where tokenAdmin matches token_owner_wallet.
 * Protected by CRON_SECRET.
 */
export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const provided = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!cronSecret || !provided || !timingSafeCompare(provided, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await refreshMasterQuery();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Batch refresh failed" },
      { status: 500 }
    );
  }
}
