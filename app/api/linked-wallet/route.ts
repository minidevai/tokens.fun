import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { eq, or } from "drizzle-orm";


export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "");
  const deployApiKey = process.env.DEPLOY_API_KEY;

  if (!apiKey || apiKey !== deployApiKey) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const twitterUserId = searchParams.get("twitterUserId");
  const twitterHandle = searchParams.get("twitterHandle");

  if (!twitterUserId && !twitterHandle) {
    return NextResponse.json(
      { error: "twitterUserId or twitterHandle is required" },
      { status: 400 }
    );
  }

  try {
    const conditions = [];
    if (twitterUserId) {
      conditions.push(eq(deployedTokens.creatorTwitterUserId, twitterUserId));
    }
    if (twitterHandle) {
      conditions.push(eq(deployedTokens.creatorTwitterHandle, twitterHandle.toLowerCase()));
    }

    const result = await db
      .select({ walletAddress: users.walletAddress })
      .from(deployedTokens)
      .innerJoin(users, eq(deployedTokens.userId, users.id))
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .limit(1);

    if (result.length === 0) {
      return NextResponse.json({ connected: false });
    }

    return NextResponse.json({
      connected: true,
      walletAddress: result[0].walletAddress,
    });
  } catch (error) {
    console.error("[linked-wallet] Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
