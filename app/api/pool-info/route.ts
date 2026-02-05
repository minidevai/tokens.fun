import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const tokenAddress = searchParams.get("token");

  if (!tokenAddress) {
    return NextResponse.json({ error: "Token address required" }, { status: 400 });
  }

  try {
    // First, check our database for tokens deployed via our ClankerV4 contracts
    const ourToken = await db
      .select()
      .from(deployedTokens)
      .where(eq(deployedTokens.tokenAddress, tokenAddress))
      .limit(1);

    if (ourToken.length > 0) {
      const token = ourToken[0];
      return NextResponse.json({
        poolAddress: token.poolId || null, // Pool ID from our deployment
        contractAddress: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        pair: "WETH", // Our tokens are paired with WETH
        chainId: 8453, // Base mainnet
        // Additional ClankerV4 specific data
        tokenAdmin: token.tokenAdmin,
        poolHook: token.poolHook,
        locker: token.locker,
        feeType: token.feeType,
        pairedToken: token.pairedToken,
        isOurToken: true, // Flag to indicate this is from our contracts
      });
    }

    // Token not found in our database
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  } catch (error) {
    console.error("Error fetching pool info:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
