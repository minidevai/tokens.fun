import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { eq } from "drizzle-orm";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

/**
 * GET /api/internal/agent-split?tokenAddress=0x...
 *
 * Internal endpoint for minidev-backend to resolve an agent's x402 split
 * address (set as X402_PAYEE_WALLET on the agent's generated apps). Keyed by
 * the agent's coin (token_address). Shares the tokens.fun <-> minidev internal
 * secret (same one save-idea forwards to minidev).
 */
function authorized(req: NextRequest): boolean {
  const provided = req.headers.get("x-internal-api-key");
  const expected =
    process.env.MINIDEV_INTERNAL_API_KEY || process.env.INTERNAL_API_KEY;
  return !!expected && !!provided && timingSafeCompare(provided, expected);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tokenAddress = req.nextUrl.searchParams
    .get("tokenAddress")
    ?.toLowerCase();
  if (!tokenAddress || !/^0x[0-9a-f]{40}$/.test(tokenAddress)) {
    return NextResponse.json(
      { error: "Valid tokenAddress is required" },
      { status: 400 },
    );
  }

  const [agent] = await db
    .select({
      splitAddress: agents.splitAddress,
      revenueWalletAddress: agents.revenueWalletAddress,
    })
    .from(agents)
    .where(eq(agents.tokenAddress, tokenAddress))
    .limit(1);

  if (!agent) {
    return NextResponse.json({ found: false }, { status: 404 });
  }

  return NextResponse.json({
    found: true,
    splitAddress: agent.splitAddress,
    revenueWalletAddress: agent.revenueWalletAddress,
  });
}
