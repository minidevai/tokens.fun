import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import {
  fetchSplitInfo,
  isEarnkitInternalConfigured,
} from "@/lib/server/earnkit-internal";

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

  if (!isEarnkitInternalConfigured()) {
    return NextResponse.json(
      { error: "Split service not configured" },
      { status: 503 },
    );
  }

  const result = await fetchSplitInfo(agent.splitAddress);
  if (!result) {
    return NextResponse.json({ error: "Earnkit unreachable" }, { status: 502 });
  }
  return NextResponse.json(result.data, { status: result.status });
}
