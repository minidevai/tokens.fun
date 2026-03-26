import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

// CORS headers — allow external DEX aggregators and integrations to read pool info
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// Dynamic fee flag for Uniswap V4 pools (0x800000)
const DYNAMIC_FEE_FLAG = 8388608;
// All Clanker pools use tick spacing 200
const CLANKER_TICK_SPACING = 200;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const tokenAddress = searchParams.get("token");

  if (!tokenAddress) {
    return NextResponse.json({ error: "Token address required" }, { status: 400, headers: CORS_HEADERS });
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

      // Reconstruct full pool key so external sites can find the correct pool
      const pairedToken = token.pairedToken || "0x4200000000000000000000000000000000000006";
      const isDynamicFee = token.feeType !== "static";
      const fee = isDynamicFee ? DYNAMIC_FEE_FLAG : (token.feeConfig as any)?.staticFee ?? DYNAMIC_FEE_FLAG;

      // Uniswap V4 currency ordering: lower address = currency0
      const currency0 = tokenAddress.toLowerCase() < pairedToken.toLowerCase() ? tokenAddress : pairedToken;
      const currency1 = tokenAddress.toLowerCase() < pairedToken.toLowerCase() ? pairedToken : tokenAddress;

      return NextResponse.json({
        poolAddress: token.poolId || null,
        contractAddress: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        pair: "WETH",
        chainId: 8453,
        // Full Uniswap V4 pool key — all fields needed to reconstruct the pool ID
        poolKey: {
          currency0,
          currency1,
          fee,
          tickSpacing: CLANKER_TICK_SPACING,
          hooks: token.poolHook || null,
        },
        poolId: token.poolId || null,
        // Legacy fields preserved for backward compatibility
        tokenAdmin: token.tokenAdmin,
        poolHook: token.poolHook,
        locker: token.locker,
        feeType: token.feeType,
        pairedToken,
        isDynamicFee,
        isOurToken: true,
      }, { headers: CORS_HEADERS });
    }

    // Token not found in our database
    return NextResponse.json({ error: "Token not found" }, { status: 404, headers: CORS_HEADERS });
  } catch (error) {
    console.error("Error fetching pool info:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
