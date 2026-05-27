import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * POST /api/activate-token-buyback
 *
 * Phase 2 of the per-token buyback flow. Called by the client AFTER the
 * Doppler deploy tx confirms — we now know the deployed token address, so
 * earnkit can attach the token-specific Turnkey policy (allowing swaps of
 * WETH/USDC → deployedToken and burn(deployedToken)) and flip the config
 * from PROVISIONING to ACTIVE.
 *
 * Non-blocking from the UX standpoint: the token already exists on-chain
 * even if this call fails. A failed activation just means the buyback
 * worker won't pick this config up until a manual retry.
 *
 * Body:
 *   configId      — id returned by Phase 1
 *   tokenAddress  — the deployed token's 0x address
 */

const EARNKIT_INTERNAL_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_INTERNAL_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

export async function POST(request: NextRequest) {
  if (!EARNKIT_INTERNAL_URL || !EARNKIT_INTERNAL_SECRET) {
    return NextResponse.json(
      { error: "Buyback activation is not configured" },
      { status: 503 },
    );
  }

  const user = await verifyPrivyToken(request.headers.get("authorization"));
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    configId?: string;
    tokenAddress?: string;
    // V4 pool details — required for Doppler tokens (they trade on Uniswap V4
    // multicurve, not V3). Caller resolves these via /api/pool-key.
    swapVenue?: "UNISWAP_V3" | "UNISWAP_V4";
    v4PoolHook?: string;
    v4PairedToken?: string;
    v4TickSpacing?: number;
    v4FeeFlag?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.configId || typeof body.configId !== "string") {
    return NextResponse.json({ error: "configId is required" }, { status: 400 });
  }
  if (!body.tokenAddress || !isAddress(body.tokenAddress)) {
    return NextResponse.json({ error: "tokenAddress must be a valid 0x address" }, { status: 400 });
  }

  try {
    const upstream = await fetch(
      `${EARNKIT_INTERNAL_URL.replace(/\/$/, "")}/api/internal/activate-token-buyback`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": EARNKIT_INTERNAL_SECRET,
        },
        body: JSON.stringify({
          configId: body.configId,
          tokenAddress: body.tokenAddress,
          swapVenue: body.swapVenue ?? "UNISWAP_V4", // tokens.fun deploys are V4
          v4PoolHook: body.v4PoolHook,
          v4PairedToken: body.v4PairedToken,
          v4TickSpacing: body.v4TickSpacing,
          v4FeeFlag: body.v4FeeFlag,
        }),
      },
    );

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("[activate-token-buyback] earnkit rejected:", upstream.status, payload);
      return NextResponse.json(
        { error: payload?.error ?? "Earnkit activation failed", upstreamStatus: upstream.status },
        { status: 502 },
      );
    }
    return NextResponse.json(payload);
  } catch (err) {
    console.error("[activate-token-buyback] fetch failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Earnkit unreachable" },
      { status: 502 },
    );
  }
}
