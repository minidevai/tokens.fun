import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ethers } from "ethers";
import { getChain } from "@/lib/chains/registry";
import { getNumeraire, listNumeraires } from "@/lib/launch/numeraires";

// Public endpoint for DEX aggregators and external integrations
// Returns the complete Uniswap V4 pool key needed to route swaps through Clanker pools

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// Dynamic fee flag for Uniswap V4 (0x800000 = 8388608)
const DYNAMIC_FEE_FLAG = 0x800000;
// All Clanker pools use tick spacing 200
const CLANKER_TICK_SPACING = 200;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const tokenAddress = searchParams.get("token");

  if (!tokenAddress) {
    return NextResponse.json(
      { error: "Token address required. Usage: /api/pool-key?token=0xTOKEN_ADDRESS" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  try {
    const result = await db
      .select()
      .from(deployedTokens)
      // Lower-cased: the column stores lower-case, but every explorer, every
      // wallet and viem's own getAddress() emit the EIP-55 CHECKSUMMED form, so
      // the obvious call used to return "Token not found". /api/pool-info
      // already got this right with LOWER() = LOWER().
      .where(eq(deployedTokens.tokenAddress, tokenAddress.toLowerCase()))
      .limit(1);

    if (result.length === 0) {
      return NextResponse.json({ error: "Token not found" }, { status: 404, headers: CORS_HEADERS });
    }

    const token = result[0];

    if (!token.poolId || !token.poolHook) {
      return NextResponse.json(
        { error: "Pool not yet initialized for this token" },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    const chain = getChain(token.chainId ?? 8453);

    // ── Numeraire allow-list gate ────────────────────────────────────────
    // This response is documented as "pass this directly to the Universal
    // Router", so the pool key below is what integrators actually swap
    // through. `paired_token` is a stored column that predates the
    // save-deployment allow-list, so re-check it here: an unvetted numeraire
    // means an unvetted pool, and we refuse rather than route buyers into it.
    // A missing column is the legacy default (the chain's WETH) and stays served.
    const rowChainId = token.chainId ?? 8453;
    const numeraire = token.pairedToken
      ? getNumeraire(rowChainId, token.pairedToken)
      : (listNumeraires(rowChainId).find((n) => n.symbol === "WETH") ?? null);
    if (!numeraire) {
      return NextResponse.json(
        {
          error:
            "This token's paired numeraire is not on the allow-list for its chain; " +
            "the pool key is not served.",
          token: token.tokenAddress,
          chainId: rowChainId,
        },
        { status: 409, headers: CORS_HEADERS },
      );
    }
    const pairedToken = numeraire.address;
    // Every Clanker v4 pool is hook-controlled → uses the dynamic-fee flag (0x800000)
    // in the PoolKey, whether the fee RATE is static (Robinhood) or dynamic (Base).
    const isClankerHookPool = token.protocol === "clanker" || !!token.poolHook;
    const fee = isClankerHookPool
      ? DYNAMIC_FEE_FLAG
      : (token.feeConfig as any)?.staticFee ?? DYNAMIC_FEE_FLAG;
    const isDynamicFee = fee === DYNAMIC_FEE_FLAG;

    // Uniswap V4 currency ordering: lower address (lexicographic) = currency0
    // Built from the STORED address, never the caller's. Echoing back whatever
    // casing arrived would emit a pool key whose two currencies disagree in
    // form — canonical lower-case on one side, checksummed on the other.
    const canonicalToken = token.tokenAddress.toLowerCase();
    const currency0 = canonicalToken < pairedToken.toLowerCase() ? canonicalToken : pairedToken;
    const currency1 = canonicalToken < pairedToken.toLowerCase() ? pairedToken : canonicalToken;

    // Verify computed pool ID matches stored pool ID
    const computedPoolId = ethers.utils.keccak256(
      ethers.utils.defaultAbiCoder.encode(
        ["address", "address", "uint24", "int24", "address"],
        [currency0, currency1, fee, CLANKER_TICK_SPACING, token.poolHook]
      )
    );
    const poolIdMatches = computedPoolId.toLowerCase() === token.poolId.toLowerCase();

    return NextResponse.json({
      // Full Uniswap V4 pool key — pass this directly to the Universal Router
      poolKey: {
        currency0,
        currency1,
        fee,
        tickSpacing: CLANKER_TICK_SPACING,
        hooks: token.poolHook,
      },
      // Pool ID (keccak256 of the pool key) — use this for on-chain state queries
      poolId: token.poolId,
      poolIdVerified: poolIdMatches,

      // Swap routing info
      chainId: chain.chainId,
      universalRouter: chain.uniUniversalRouter,
      isDynamicFee,

      // hookData format required by Clanker hooks when calling Universal Router:
      // abi.encode(address referrer, bytes data)
      // For no referrer: abi.encode(address(0), bytes(""))
      // Hex: 0x0000000000000000000000000000000000000000000000000000000000000000
      //         0000000000000000000000000000000000000000000000000000000000000040
      //         0000000000000000000000000000000000000000000000000000000000000000
      hookDataFormat: "abi.encode(address referrer, bytes data)",
      hookDataNoReferrer: ethers.utils.defaultAbiCoder.encode(
        ["address", "bytes"],
        [ethers.constants.AddressZero, "0x"]
      ),

      // Token info
      token: {
        address: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        decimals: token.decimals,
      },
      // Bare address, kept for the consumers that already read it.
      pairedToken,
      // The paired side's own identity.
      //
      // `token.decimals` above is the LAUNCHED coin and is always 18. Until USDG
      // every numeraire was 18 too, so an integrator reading across — or just
      // assuming — was never punished for it. USDG is 6, and this response is
      // documented as something you hand straight to the Universal Router, so a
      // wrong assumption here is a 10^12x error in a real swap amount.
      //
      // Additive on purpose: `pairedToken` above is unchanged.
      pairedTokenInfo: {
        address: numeraire.address,
        symbol: numeraire.symbol,
        decimals: numeraire.decimals,
      },
    }, { headers: CORS_HEADERS });
  } catch (error) {
    console.error("Error fetching pool key:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
