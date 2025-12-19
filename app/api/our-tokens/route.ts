import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, eq } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const limit = parseInt(searchParams.get("limit") || "10");

    // Fetch our deployed tokens from database with user info
    const tokens = await db
      .select({
        token: deployedTokens,
        user: users,
      })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .orderBy(desc(deployedTokens.createdAt))
      .limit(limit);

    // Fetch market data from Clanker for each token
    const tokensWithMarketData = await Promise.all(
      tokens.map(async (row) => {
        try {
          // Fetch token data from Clanker API
          const clankerResponse = await fetch(
            `https://www.clanker.world/api/tokens/${row.token.tokenAddress}?includeMarket=true`,
            {
              headers: {
                "Accept": "application/json",
              },
              next: { revalidate: 60 }, // Cache for 60 seconds
            }
          );

          if (!clankerResponse.ok) {
            console.warn(`Failed to fetch Clanker data for ${row.token.tokenAddress}`);
            return {
              ...row.token,
              user: row.user,
              marketData: null,
            };
          }

          const clankerData = await clankerResponse.json();

          return {
            ...row.token,
            user: row.user,
            marketData: {
              price: clankerData.price || null,
              marketCap: clankerData.marketCap || null,
              volume24h: clankerData.volume24h || null,
              priceChange24h: clankerData.priceChange24h || null,
              holders: clankerData.holders || null,
              liquidity: clankerData.liquidity || null,
            },
            clankerUrl: `https://clanker.world/clanker/${row.token.tokenAddress}`,
            basescanUrl: `https://basescan.org/address/${row.token.tokenAddress}`,
          };
        } catch (error) {
          console.error(`Error fetching market data for ${row.token.tokenAddress}:`, error);
          return {
            ...row.token,
            user: row.user,
            marketData: null,
            clankerUrl: `https://clanker.world/clanker/${row.token.tokenAddress}`,
            basescanUrl: `https://basescan.org/address/${row.token.tokenAddress}`,
          };
        }
      })
    );

    return NextResponse.json({
      success: true,
      tokens: tokensWithMarketData,
      count: tokensWithMarketData.length,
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
