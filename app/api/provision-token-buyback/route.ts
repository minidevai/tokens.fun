import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * POST /api/provision-token-buyback
 *
 * Phase 1 of the per-token buyback flow. Called by the client BEFORE the user
 * signs the Doppler deploy tx — we need a Turnkey wallet address to include
 * as a beneficiary, but we don't yet know what token address the deploy will
 * produce.
 *
 * Proxies to earnkit's internal /api/internal/provision-token-buyback-wallet
 * (server-to-server, secured by EARNKIT_INTERNAL_SECRET).
 *
 * Body:
 *   tokenId          — caller-generated stable ID for the token-to-be (nanoid)
 *   creatorAddress   — user's wallet, also used as recovery address in the policy
 *   userEmail        — Privy email; becomes the Turnkey sub-org root authenticator
 *   thresholdUsd?    — optional buyback threshold (defaults to platform minimum)
 *
 * Returns:
 *   { walletAddress, configId, subOrgId }
 */

const EARNKIT_INTERNAL_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_INTERNAL_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

export async function POST(request: NextRequest) {
  if (!EARNKIT_INTERNAL_URL || !EARNKIT_INTERNAL_SECRET) {
    return NextResponse.json(
      { error: "Buyback provisioning is not configured (missing EARNKIT_INTERNAL_URL / EARNKIT_INTERNAL_SECRET)" },
      { status: 503 },
    );
  }

  const user = await verifyPrivyToken(request.headers.get("authorization"));
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    tokenId?: string;
    creatorAddress?: string;
    userEmail?: string;
    thresholdUsd?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.tokenId || typeof body.tokenId !== "string") {
    return NextResponse.json({ error: "tokenId is required" }, { status: 400 });
  }
  if (!body.creatorAddress || !isAddress(body.creatorAddress)) {
    return NextResponse.json({ error: "creatorAddress must be a valid 0x address" }, { status: 400 });
  }
  if (!body.userEmail || typeof body.userEmail !== "string") {
    return NextResponse.json(
      { error: "userEmail is required (Turnkey root authenticator)" },
      { status: 400 },
    );
  }

  try {
    const upstream = await fetch(
      `${EARNKIT_INTERNAL_URL.replace(/\/$/, "")}/api/internal/provision-token-buyback-wallet`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": EARNKIT_INTERNAL_SECRET,
        },
        body: JSON.stringify({
          tokenId: body.tokenId,
          creatorAddress: body.creatorAddress,
          userEmail: body.userEmail,
          thresholdUsd: body.thresholdUsd,
        }),
      },
    );

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("[provision-token-buyback] earnkit rejected:", upstream.status, payload);
      return NextResponse.json(
        { error: payload?.error ?? "Earnkit provisioning failed", upstreamStatus: upstream.status },
        { status: 502 },
      );
    }
    return NextResponse.json(payload);
  } catch (err) {
    console.error("[provision-token-buyback] fetch failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Earnkit unreachable" },
      { status: 502 },
    );
  }
}
