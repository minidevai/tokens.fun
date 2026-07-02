import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, isNotNull } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

export async function GET(request: NextRequest) {
  try {
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    // Use verified wallet — don't trust query params for identity
    const walletAddress = verifiedUser.walletAddress;

    // Find all tokens where this wallet is the referrer
    const referredTokens = await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        name: deployedTokens.name,
        symbol: deployedTokens.symbol,
        imageUrl: deployedTokens.imageUrl,
        dopplerCollectedRevenueUsd: deployedTokens.dopplerCollectedRevenueUsd,
      })
      .from(deployedTokens)
      .where(eq(deployedTokens.referrerWallet, walletAddress));

    let totalEarnings = 0;
    const tokens = referredTokens.map((token) => {
      const revenue = token.dopplerCollectedRevenueUsd
        ? parseFloat(token.dopplerCollectedRevenueUsd)
        : 0;
      const referralEarning = revenue * 0.10;
      totalEarnings += referralEarning;

      return {
        tokenAddress: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        imageUrl: token.imageUrl,
        revenue,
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
