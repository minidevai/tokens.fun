import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { resolveLiveTwitterHandle } from "@/lib/twitter";

/**
 * POST /api/link-twitter
 * Saves a user's verified Twitter handle from their Privy JWT.
 * The Twitter handle is extracted from the verified JWT — NOT from the request body.
 */
export async function POST(request: NextRequest) {
  try {
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    if (!verifiedUser.linkedTwitter) {
      return NextResponse.json({ error: "No Twitter account linked in Privy" }, { status: 400 });
    }

    const { privyUserId, walletAddress, linkedTwitter } = verifiedUser;

    // Privy's cached username goes stale when the user renames their X handle.
    // Resolve the live handle by the stable Twitter user ID (subject).
    const liveHandle = await resolveLiveTwitterHandle(
      linkedTwitter.subject,
      linkedTwitter.username,
    );
    const twitterHandle = liveHandle.toLowerCase();
    console.log("[link-twitter] Verified:", {
      privyUserId,
      walletAddress,
      twitterHandle,
      cachedHandle: linkedTwitter.username.toLowerCase(),
    });

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.id, privyUserId), eq(users.walletAddress, walletAddress)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(users)
        .set({
          twitterHandle,
          twitterUserId: linkedTwitter.subject,
          // Reconnecting X clears any prior disconnect revocation.
          botLaunchRevoked: false,
        })
        .where(eq(users.id, existing[0].id));
      console.log("[link-twitter] Updated existing user:", existing[0].id);
    } else {
      await db.insert(users).values({
        id: privyUserId,
        walletAddress,
        twitterHandle,
        twitterUserId: linkedTwitter.subject,
        botLaunchRevoked: false,
      });
      console.log("[link-twitter] Created new user:", privyUserId);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[link-twitter] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
