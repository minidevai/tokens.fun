import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { sql } from "drizzle-orm";
import { keccak256, encodeAbiParameters, getAddress } from "viem";
import { getNumeraire, listNumeraires } from "@/lib/launch/numeraires";

/** Uniswap V4 PoolId = keccak256(abi.encode(currency0, currency1, fee, tickSpacing, hooks)). */
function computePoolId(
  currency0: string,
  currency1: string,
  fee: number,
  tickSpacing: number,
  hooks: string,
): string {
  return keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
      [getAddress(currency0), getAddress(currency1), fee, tickSpacing, getAddress(hooks)],
    ),
  );
}

// CORS headers — allow external DEX aggregators and integrations to read pool info
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// Dynamic fee flag for Uniswap V4 pools (0x800000)
const DYNAMIC_FEE_FLAG = 8388608;
// Default tick spacing for Doppler/Clanker pools
const DEFAULT_TICK_SPACING = 200;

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
    // Check our database (case-insensitive to handle checksummed addresses)
    const ourToken = await db
      .select()
      .from(deployedTokens)
      .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${tokenAddress})`)
      .limit(1);

    if (ourToken.length > 0) {
      const token = ourToken[0];

      // ── Numeraire allow-list gate ──────────────────────────────────────
      // This endpoint is public and CORS-open: aggregators trade against the
      // pool key we hand back. `paired_token` is a stored column, and rows
      // written before the save-deployment allow-list existed could carry a
      // client-chosen value. Serving a key derived from an unvetted numeraire
      // would point buyers at that pool, so refuse instead. A missing column is
      // the legacy default (the chain's WETH) and stays served.
      const rowChainId = token.chainId ?? 8453;
      const numeraire = token.pairedToken
        ? getNumeraire(rowChainId, token.pairedToken)
        : // No stored numeraire = a legacy row: the chain's WETH. `null` when the
          // stored chainId isn't one we configure (also refused, below).
          (listNumeraires(rowChainId).find((n) => n.symbol === "WETH") ?? null);
      if (!numeraire) {
        return NextResponse.json(
          {
            error:
              "This token's paired numeraire is not on the allow-list for its chain; " +
              "the pool key is not served.",
            contractAddress: token.tokenAddress,
            chainId: rowChainId,
          },
          { status: 409, headers: CORS_HEADERS },
        );
      }
      // Reconstruct full pool key so external sites can find the correct pool
      const pairedToken = numeraire.address;
      const feeConfig = token.feeConfig as any;
      // Rehype pools use dynamic fee flag (hook controls the fee)
      // Standard Multicurve uses static 10000
      const isRehype = token.feeType === "rehype" || feeConfig?.dynamicFee || feeConfig?.hookControlled;
      // Every Clanker v4 pool is hook-controlled → uses Uniswap's dynamic-fee flag
      // (0x800000) in the PoolKey, whether the fee RATE is static (Robinhood) or
      // dynamic (Base). The rate model lives in `feeType`, NOT the pool fee flag.
      const isClankerHookPool = token.protocol === "clanker";
      const isDynamicFee =
        isClankerHookPool || isRehype || (token.feeType === "dynamic" && !feeConfig?.staticFee);
      const fee = isDynamicFee ? DYNAMIC_FEE_FLAG : (feeConfig?.staticFee ?? feeConfig?.fee ?? 10000);

      // Uniswap V4 currency ordering: lower address = currency0 (use DB addresses, not query param)
      const tokenAddr = token.tokenAddress.toLowerCase();
      const pairedAddr = pairedToken.toLowerCase();
      const currency0 = tokenAddr < pairedAddr ? tokenAddr : pairedAddr;
      const currency1 = tokenAddr < pairedAddr ? pairedAddr : tokenAddr;
      const tickSpacing = feeConfig?.tickSpacing ?? DEFAULT_TICK_SPACING;

      // Clanker pools don't persist a poolId (fee claiming is token-keyed), so
      // derive it deterministically from the pool key when it's missing.
      let poolId = token.poolId || null;
      if (!poolId && token.poolHook) {
        try {
          poolId = computePoolId(currency0, currency1, fee, tickSpacing, token.poolHook);
        } catch {
          poolId = null;
        }
      }

      return NextResponse.json({
        poolAddress: poolId,
        contractAddress: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        pair: numeraire.symbol,
        chainId: rowChainId,
        protocol: token.protocol ?? "doppler",
        // Full Uniswap V4 pool key — all fields needed to reconstruct the pool ID
        poolKey: {
          currency0,
          currency1,
          fee,
          tickSpacing,
          hooks: token.poolHook || null,
        },
        poolId,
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
