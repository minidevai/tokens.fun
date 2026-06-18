import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { agents } from "@/db/schema";

/**
 * GET /api/coin/[id]/buyback-history  (PUBLIC)
 *
 * Public buyback view for an agent coin — shown to everyone on the agent page's
 * Buybacks tab. Reads the agent's buyback config (agents row) and, when an
 * earnkit buyback config id is present, proxies its on-chain history (recent
 * burns + accumulated balance). Degrades gracefully to config-only so the panel
 * always renders something useful (config + the buyback wallet to inspect).
 *
 * Unauthenticated on purpose: all of it is public on-chain data.
 */
const EARNKIT_INTERNAL_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_INTERNAL_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

export const revalidate = 60;

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Token id required" }, { status: 400 });
  }

  const [agent] = await db
    .select({
      buybackEnabled: agents.buybackEnabled,
      buybackPercent: agents.buybackPercent,
      buybackWalletAddress: agents.buybackWalletAddress,
      buybackConfigId: agents.buybackConfigId,
    })
    .from(agents)
    .where(sql`lower(${agents.tokenAddress}) = ${id.toLowerCase()}`)
    .limit(1);

  if (!agent || !agent.buybackEnabled || !agent.buybackPercent) {
    return NextResponse.json({ configured: false });
  }

  const base = {
    configured: true,
    buybackPercent: agent.buybackPercent,
    buybackWalletAddress: agent.buybackWalletAddress ?? null,
  };

  // Live history only when earnkit has a config id for this buyback.
  if (
    agent.buybackConfigId &&
    EARNKIT_INTERNAL_URL &&
    EARNKIT_INTERNAL_SECRET
  ) {
    try {
      const upstream = await fetch(
        `${EARNKIT_INTERNAL_URL.replace(/\/$/, "")}/api/internal/token-buyback-status?configId=${encodeURIComponent(
          agent.buybackConfigId,
        )}`,
        { headers: { "x-internal-secret": EARNKIT_INTERNAL_SECRET } },
      );
      const payload = await upstream.json().catch(() => ({}));
      if (upstream.ok) {
        return NextResponse.json({ ...base, live: true, ...payload });
      }
    } catch {
      /* fall through to config-only */
    }
  }

  return NextResponse.json({ ...base, live: false });
}
