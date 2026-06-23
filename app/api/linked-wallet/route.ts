import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

// This endpoint gates X-bot launches and MUST always reflect the live link/revoke
// state — never a cached value. force-dynamic defeats Next.js route caching, and
// every response carries Cache-Control: no-store to defeat any CDN/proxy cache.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" } as const;

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "");
  const deployApiKey = process.env.DEPLOY_API_KEY || "";

  if (!apiKey || !deployApiKey || !timingSafeCompare(apiKey, deployApiKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const twitterUserId = searchParams.get("twitterUserId");
  const twitterHandle = searchParams.get("twitterHandle");

  if (!twitterUserId && !twitterHandle) {
    return NextResponse.json({ error: "twitterUserId or twitterHandle is required" }, { status: 400 });
  }

  console.log("[linked-wallet] Lookup:", { twitterUserId, twitterHandle });

  try {
    // Check 1: users table (populated when Twitter is connected via Privy)
    const userConditions = [];
    if (twitterUserId) userConditions.push(eq(users.twitterUserId, twitterUserId));
    if (twitterHandle) userConditions.push(eq(users.twitterHandle, twitterHandle.toLowerCase()));

    const fromUsers = await db
      .select({ walletAddress: users.walletAddress })
      .from(users)
      .where(userConditions.length === 1 ? userConditions[0] : or(...userConditions))
      .limit(1);

    console.log("[linked-wallet] users table result:", fromUsers.length > 0 ? fromUsers[0].walletAddress : "none");

    if (fromUsers.length > 0) {
      return NextResponse.json({ connected: true, walletAddress: fromUsers[0].walletAddress }, { headers: NO_STORE });
    }

    // Check 2: deployedTokens table (fallback for users who deployed before link-twitter was added)
    const tokenConditions = [];
    if (twitterUserId) tokenConditions.push(eq(deployedTokens.creatorTwitterUserId, twitterUserId));
    if (twitterHandle) tokenConditions.push(eq(deployedTokens.creatorTwitterHandle, twitterHandle.toLowerCase()));

    // Exclude users who disconnected X — a revoked user keeps their past tokens'
    // attribution, but the bot must not launch for them off that history.
    const tokenMatch = tokenConditions.length === 1 ? tokenConditions[0] : or(...tokenConditions);

    const fromTokens = await db
      .select({ walletAddress: users.walletAddress })
      .from(deployedTokens)
      .innerJoin(users, eq(deployedTokens.userId, users.id))
      .where(and(tokenMatch, eq(users.botLaunchRevoked, false)))
      .limit(1);

    console.log("[linked-wallet] deployedTokens table result:", fromTokens.length > 0 ? fromTokens[0].walletAddress : "none");

    if (fromTokens.length > 0) {
      return NextResponse.json({ connected: true, walletAddress: fromTokens[0].walletAddress }, { headers: NO_STORE });
    }

    console.log("[linked-wallet] No match found — returning connected: false");
    return NextResponse.json({ connected: false }, { headers: NO_STORE });
  } catch (error) {
    console.error("[linked-wallet] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
