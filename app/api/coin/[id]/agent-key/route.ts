import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { agents, deployedTokens, users } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * POST /api/coin/[id]/agent-key
 *
 * Create a fresh minidev API key and scope it to this agent's coin — the
 * recovery path for a misplaced/never-saved key. Apps the agent builds with the
 * returned key inherit the token (project.token_address) → they're tracked to
 * the agent and route x402 to its split. Returns the key plaintext ONCE.
 *
 * Owner-gated: caller must be the token's deployer/admin (or the agent's owner).
 */
const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL;
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY;

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const verifiedUser = await verifyPrivyToken(
    request.headers.get("authorization"),
  );
  if (!verifiedUser?.walletAddress) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const wallet = verifiedUser.walletAddress.toLowerCase();

  const { id } = await context.params;
  const tokenAddress = (id || "").toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(tokenAddress)) {
    return NextResponse.json({ error: "Valid token id required" }, { status: 400 });
  }

  // Must be an agent coin, and the caller must own it.
  const [agent] = await db
    .select({ id: agents.id })
    .from(agents)
    .where(sql`lower(${agents.tokenAddress}) = ${tokenAddress}`)
    .limit(1);
  if (!agent) {
    return NextResponse.json({ error: "Not an agent coin" }, { status: 404 });
  }

  const [token] = await db
    .select({
      deployer: deployedTokens.deployerAddress,
      admin: deployedTokens.tokenAdmin,
      userId: deployedTokens.userId,
    })
    .from(deployedTokens)
    .where(sql`lower(${deployedTokens.tokenAddress}) = ${tokenAddress}`)
    .limit(1);
  const [userRow] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.walletAddress}) = ${wallet}`)
    .limit(1);
  const ownsToken =
    token &&
    (token.deployer?.toLowerCase() === wallet ||
      token.admin?.toLowerCase() === wallet ||
      (userRow && token.userId === userRow.id));
  if (!ownsToken) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  if (!MINIDEV_API_URL || !MINIDEV_API_KEY) {
    return NextResponse.json(
      { error: "Skill service not configured" },
      { status: 503 },
    );
  }
  const base = MINIDEV_API_URL.replace(/\/$/, "");

  try {
    // 1. Create the key for the owner's wallet.
    const createRes = await fetch(`${base}/api/internal/keys`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({
        walletAddress: verifiedUser.walletAddress,
        name: "agent",
      }),
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created.id) {
      return NextResponse.json(
        { error: created.error || "Failed to create key" },
        { status: 502 },
      );
    }

    // 2. Scope it to this agent's coin.
    const scopeRes = await fetch(
      `${base}/api/internal/keys/${encodeURIComponent(created.id)}/scope`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-api-key": MINIDEV_API_KEY,
        },
        body: JSON.stringify({
          walletAddress: verifiedUser.walletAddress,
          tokenAddress,
        }),
      },
    );
    if (!scopeRes.ok) {
      const scopeErr = await scopeRes.json().catch(() => ({}));
      return NextResponse.json(
        {
          error: scopeErr.error || "Key created but scoping failed",
          key: created.key,
          keyPrefix: created.keyPrefix,
          scoped: false,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      key: created.key,
      keyPrefix: created.keyPrefix,
      id: created.id,
      scoped: true,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Skill service unreachable" },
      { status: 502 },
    );
  }
}
