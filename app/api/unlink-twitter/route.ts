import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * POST /api/unlink-twitter
 * Called when a user disconnects their X account. Clears the linked handle from
 * our DB and flags the account as bot-launch-revoked, so the X-bot can no longer
 * launch on their behalf — including via the deployedTokens historical fallback
 * in /api/linked-wallet. Past tokens keep their creator attribution.
 *
 * The user is identified from their verified Privy JWT (by Privy id OR wallet) —
 * NOT from the request body. Note: by the time this runs the X account is already
 * unlinked in Privy, so we match the row by user identity, not by handle.
 */
export async function POST(request: NextRequest) {
  try {
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { privyUserId, walletAddress } = verifiedUser;

    const result = await db
      .update(users)
      .set({
        twitterHandle: null,
        twitterUserId: null,
        botLaunchRevoked: true,
      })
      .where(or(eq(users.id, privyUserId), eq(users.walletAddress, walletAddress)))
      .returning({ id: users.id });

    console.log("[unlink-twitter] Revoked for:", {
      privyUserId,
      walletAddress,
      rowsUpdated: result.length,
    });

    return NextResponse.json({ success: true, revoked: result.length });
  } catch (error) {
    console.error("[unlink-twitter] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
