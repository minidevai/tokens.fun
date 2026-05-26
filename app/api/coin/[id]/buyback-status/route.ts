import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * GET /api/coin/[id]/buyback-status
 *
 * Returns the live buyback state (wallet balance, recent burns) for a token's
 * dedicated Turnkey buyback wallet. Used by the admin page to give the deployer
 * visibility into what's accumulated and what's been burned.
 *
 * Anyone authenticated can view (the data is on-chain anyway and links to
 * Basescan are public); auth here is purely to throttle requests via Privy.
 */

const EARNKIT_INTERNAL_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_INTERNAL_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const user = await verifyPrivyToken(request.headers.get("authorization"));
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Token id required" }, { status: 400 });
  }

  const rows = await db
    .select({
      buybackConfigId: deployedTokens.buybackConfigId,
      buybackWalletAddress: deployedTokens.buybackWalletAddress,
      buybackPercent: deployedTokens.buybackPercent,
    })
    .from(deployedTokens)
    .where(eq(deployedTokens.tokenAddress, id.toLowerCase()))
    .limit(1);

  if (rows.length === 0) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  const { buybackConfigId, buybackWalletAddress, buybackPercent } = rows[0];

  if (!buybackConfigId) {
    // Legacy token deployed before per-token buyback shipped.
    return NextResponse.json({
      configured: false,
      buybackWalletAddress: buybackWalletAddress ?? null,
      buybackPercent: buybackPercent ?? null,
    });
  }

  if (!EARNKIT_INTERNAL_URL || !EARNKIT_INTERNAL_SECRET) {
    // Configured at DB level but earnkit unreachable from this env — still
    // return the persisted config so the UI can show what we know.
    return NextResponse.json({
      configured: true,
      live: false,
      buybackConfigId,
      buybackWalletAddress,
      buybackPercent,
    });
  }

  try {
    const upstream = await fetch(
      `${EARNKIT_INTERNAL_URL.replace(/\/$/, "")}/api/internal/token-buyback-status?configId=${encodeURIComponent(buybackConfigId)}`,
      {
        method: "GET",
        headers: { "x-internal-secret": EARNKIT_INTERNAL_SECRET },
      },
    );
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return NextResponse.json({
        configured: true,
        live: false,
        error: payload?.error ?? `Upstream ${upstream.status}`,
        buybackConfigId,
        buybackWalletAddress,
        buybackPercent,
      });
    }
    return NextResponse.json({
      configured: true,
      live: true,
      buybackPercent,
      ...payload,
    });
  } catch (err) {
    return NextResponse.json({
      configured: true,
      live: false,
      error: err instanceof Error ? err.message : "Earnkit unreachable",
      buybackConfigId,
      buybackWalletAddress,
      buybackPercent,
    });
  }
}
