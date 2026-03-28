import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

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
    const { walletAddress, twitterHandle, twitterUserId } = body;
    console.log("[link-twitter] Received:", { walletAddress, twitterHandle, twitterUserId });

    if (!walletAddress || !twitterHandle || !twitterUserId) {
      console.warn("[link-twitter] Missing fields:", { walletAddress: !!walletAddress, twitterHandle: !!twitterHandle, twitterUserId: !!twitterUserId });
      return NextResponse.json({ error: "walletAddress, twitterHandle and twitterUserId are required" }, { status: 400 });
    }

    const existing = await db.select().from(users).where(eq(users.walletAddress, walletAddress.toLowerCase())).limit(1);
    console.log("[link-twitter] User lookup result:", existing.length > 0 ? `found id=${existing[0].id}` : "not found");

    if (existing.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    await db
      .update(users)
      .set({ twitterHandle: twitterHandle.toLowerCase(), twitterUserId })
      .where(eq(users.walletAddress, walletAddress.toLowerCase()));

    console.log("[link-twitter] Updated user twitter data for wallet:", walletAddress);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[link-twitter] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
