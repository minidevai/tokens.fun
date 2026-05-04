import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, eq, and, or, isNull, sql } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const limit = Math.min(parseInt(searchParams.get("limit") || "10"), 100);
    const isAgentTokenParam = searchParams.get("isAgentToken");
    const sortBy = searchParams.get("sortBy") || "recent"; // volume | marketCap | revenue | recent

    // Build where conditions
    const whereConditions = [];
    if (isAgentTokenParam !== null) {
      const isAgent = isAgentTokenParam === "true";
      if (isAgent) {
        // Agent tokens: isAgentToken = true
        whereConditions.push(eq(deployedTokens.isAgentToken, true));
      } else {
        // App tokens: isAgentToken = false OR isAgentToken IS NULL (treat NULL as app token)
        whereConditions.push(
          or(
            eq(deployedTokens.isAgentToken, false),
            isNull(deployedTokens.isAgentToken)
          )
        );
      }
    }

    const orderByClause =
      sortBy === "volume"
        ? desc(sql`COALESCE(${deployedTokens.cachedVolume24h}::numeric, 0)`)
        : sortBy === "marketCap"
          ? desc(sql`COALESCE(${deployedTokens.cachedMarketCap}::numeric, 0)`)
          : sortBy === "revenue"
            ? desc(sql`COALESCE(${deployedTokens.dopplerCollectedRevenueUsd}::numeric, 0)`)
            : desc(deployedTokens.createdAt);

    // Fetch our deployed tokens from database with user info
    const tokens = await db
      .select({
        token: deployedTokens,
        user: users,
      })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
      .orderBy(orderByClause)
      .limit(limit);

    // Format tokens for response
    const formattedTokens = tokens.map((row) => {
      // Convert BigInt to string for JSON serialization
      const tokenData = {
        ...row.token,
        blockNumber: row.token.blockNumber?.toString() || null,
      };
      return {
        ...tokenData,
        user: row.user ? {
          walletAddress: row.user.walletAddress,
          displayName: row.user.displayName,
          avatarUrl: row.user.avatarUrl,
        } : null,
        revenue: row.token.dopplerCollectedRevenueUsd
          ? parseFloat(row.token.dopplerCollectedRevenueUsd)
          : 0,
        basescanUrl: `https://basescan.org/address/${row.token.tokenAddress}`,
      };
    });

    return NextResponse.json({
      success: true,
      tokens: formattedTokens,
      count: formattedTokens.length,
    });
  } catch (error) {
    console.error("Error fetching our tokens:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch tokens",
      },
      { status: 500 }
    );
  }
}
