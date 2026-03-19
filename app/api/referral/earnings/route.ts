import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, isNotNull } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const walletAddress = searchParams.get("walletAddress");

    if (!walletAddress) {
      return NextResponse.json(
        { error: "walletAddress parameter is required" },
        { status: 400 }
      );
    }

    // Find all tokens where this wallet is the referrer
    const referredTokens = await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        name: deployedTokens.name,
        symbol: deployedTokens.symbol,
        imageUrl: deployedTokens.imageUrl,
        duneRevenueCached: deployedTokens.duneRevenueCached,
      })
      .from(deployedTokens)
      .where(eq(deployedTokens.referrerWallet, walletAddress));

    let totalEarnings = 0;
    const tokens = referredTokens.map((token) => {
      const duneRevenue = token.duneRevenueCached
        ? parseFloat(token.duneRevenueCached)
        : 0;
      const referralEarning = duneRevenue * 0.10;
      totalEarnings += referralEarning;

      return {
        tokenAddress: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        imageUrl: token.imageUrl,
        duneRevenue,
        referralEarning,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        totalEarnings,
        tokenCount: tokens.length,
        tokens,
      },
    });
  } catch (error) {
    console.error("Failed to fetch referral earnings:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch referral earnings",
      },
      { status: 500 }
    );
  }
}
