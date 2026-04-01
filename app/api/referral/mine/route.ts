import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { referralCodes, users } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

export async function GET(request: NextRequest) {
  try {
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    // Use verified identity — don't trust query params
    const userId = verifiedUser.privyUserId;
    const walletAddress = verifiedUser.walletAddress;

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
