import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * GET /api/coin/[id]/split-info
 *
 * Resolves the agent coin's split address (agents row) and proxies earnkit's
 * /api/internal/split-info, returning the split's exact on-chain config
 * (recipients/allocations/totalAllocation/distributionIncentive) + distributable
 * balances. Used by the admin "Withdraw from splits" flow to call distribute()
 * with the real on-chain config (no reconstruction → no revert).
 *
 * Auth: any Privy-authenticated user (throttle); the data is on-chain anyway and
 * the actual withdraw is wallet-gated (only a recipient can pull their balance).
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

  const [agent] = await db
    .select({ splitAddress: agents.splitAddress })
    .from(agents)
    .where(sql`lower(${agents.tokenAddress}) = ${id.toLowerCase()}`)
    .limit(1);

  if (!agent?.splitAddress) {
    return NextResponse.json(
      { error: "No revenue split for this agent" },
      { status: 404 },
    );
  }

  if (!EARNKIT_INTERNAL_URL || !EARNKIT_INTERNAL_SECRET) {
    return NextResponse.json(
      { error: "Split service not configured" },
      { status: 503 },
    );
  }

  try {
    const upstream = await fetch(
      `${EARNKIT_INTERNAL_URL.replace(/\/$/, "")}/api/internal/split-info?splitAddress=${encodeURIComponent(
        agent.splitAddress,
      )}`,
      { headers: { "x-internal-secret": EARNKIT_INTERNAL_SECRET } },
    );
    const payload = await upstream.json().catch(() => ({}));
    return NextResponse.json(payload, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Earnkit unreachable" },
      { status: 502 },
    );
  }
}
