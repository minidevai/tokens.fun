import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, or } from "drizzle-orm";

/**
 * POST /api/link-twitter
 * Saves a user's Twitter handle + user ID against their wallet address.
 * Called from the frontend whenever a user connects Twitter via Privy.
 *
 * Body: { walletAddress, twitterHandle, twitterUserId }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { privyUserId, walletAddress, twitterHandle, twitterUserId } = body;
    console.log("[link-twitter] Received:", { privyUserId, walletAddress, twitterHandle, twitterUserId });

    if (!privyUserId || !walletAddress || !twitterHandle || !twitterUserId) {
      console.warn("[link-twitter] Missing fields:", { privyUserId: !!privyUserId, walletAddress: !!walletAddress, twitterHandle: !!twitterHandle, twitterUserId: !!twitterUserId });
      return NextResponse.json({ error: "privyUserId, walletAddress, twitterHandle and twitterUserId are required" }, { status: 400 });
    }

    const normalizedWallet = walletAddress.toLowerCase();
    const normalizedHandle = twitterHandle.toLowerCase();

    // Find existing user by Privy ID or wallet (handles all cases: new, existing, anonymous)
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.id, privyUserId), eq(users.walletAddress, normalizedWallet)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(users)
        .set({ twitterHandle: normalizedHandle, twitterUserId })
        .where(eq(users.id, existing[0].id));
      console.log("[link-twitter] Updated existing user:", existing[0].id);
    } else {
      await db.insert(users).values({
        id: privyUserId,
        walletAddress: normalizedWallet,
        twitterHandle: normalizedHandle,
        twitterUserId,
      });
      console.log("[link-twitter] Created new user:", privyUserId);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[link-twitter] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
