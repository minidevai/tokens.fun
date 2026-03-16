import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { referralCodes, users } from "@/db/schema";
import { eq, or } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const walletAddress = searchParams.get("walletAddress");

    if (!userId && !walletAddress) {
      return NextResponse.json({ error: "Missing userId or walletAddress parameter" }, { status: 400 });
    }

    // First try by userId directly
    if (userId) {
      const existing = await db
        .select()
        .from(referralCodes)
        .where(eq(referralCodes.userId, userId))
        .limit(1);

      if (existing.length > 0) {
        return NextResponse.json({
          exists: true,
          code: existing[0].code,
          walletAddress: existing[0].walletAddress,
        });
      }

      // userId not found - check if wallet exists under a different user ID
      if (walletAddress) {
        const existingByWallet = await db
          .select()
          .from(referralCodes)
          .where(eq(referralCodes.walletAddress, walletAddress))
          .limit(1);

        if (existingByWallet.length > 0) {
          return NextResponse.json({
            exists: true,
            code: existingByWallet[0].code,
            walletAddress: existingByWallet[0].walletAddress,
          });
        }
      }
    }

    // Fallback: search by wallet address only
    if (walletAddress && !userId) {
      const existing = await db
        .select()
        .from(referralCodes)
        .where(eq(referralCodes.walletAddress, walletAddress))
        .limit(1);

      if (existing.length > 0) {
        return NextResponse.json({
          exists: true,
          code: existing[0].code,
          walletAddress: existing[0].walletAddress,
        });
      }
    }

    return NextResponse.json({ exists: false });
  } catch (error) {
    console.error("Failed to fetch referral code:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch referral code" },
      { status: 500 }
    );
  }
}
