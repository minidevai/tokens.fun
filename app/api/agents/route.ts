import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { db } from "@/db";
import { agents, deployedTokens, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import {
  earnkitSplitConfigured,
  provisionAgentSplit,
} from "@/lib/earnkit/agentSplit";

/**
 * POST /api/agents
 *
 * Creates the first-class `agents` row for a freshly launched agent coin. The
 * token must already exist in deployed_tokens (deployed + saved via the deploy
 * hook's /api/save-deployment call) so the agents.token_address FK resolves.
 *
 * Idempotent: one agent per token (token_address is unique). Caller is the
 * authenticated creator; we verify they deployed / admin the token.
 */
export async function POST(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(
    request.headers.get("authorization"),
  );
  if (!verifiedUser?.walletAddress) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }
  const wallet = verifiedUser.walletAddress.toLowerCase();

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const tokenAddress = String(body.tokenAddress || "").toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(tokenAddress)) {
    return NextResponse.json(
      { error: "Valid tokenAddress is required" },
      { status: 400 },
    );
  }
  if (!body.name || typeof body.name !== "string") {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  // The token must exist and belong to this creator. We also pull the token's
  // VERIFIED social identity (set from the deployer's Privy session in
  // save-deployment) so the agent inherits it — never the request body, which a
  // caller could set to someone else's handle (impersonation).
  const [token] = await db
    .select({
      deployer: deployedTokens.deployerAddress,
      admin: deployedTokens.tokenAdmin,
      userId: deployedTokens.userId,
      creatorTwitterHandle: deployedTokens.creatorTwitterHandle,
      creatorTwitterUserId: deployedTokens.creatorTwitterUserId,
      creatorFarcasterUsername: deployedTokens.creatorFarcasterUsername,
      creatorFarcasterFid: deployedTokens.creatorFarcasterFid,
    })
    .from(deployedTokens)
    .where(eq(deployedTokens.tokenAddress, tokenAddress))
    .limit(1);
  if (!token) {
    return NextResponse.json(
      { error: "Token not found — deploy the token first" },
      { status: 404 },
    );
  }

  const [userRow] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.walletAddress, wallet))
    .limit(1);
  if (!userRow) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const ownsToken =
    token.deployer?.toLowerCase() === wallet ||
    token.admin?.toLowerCase() === wallet ||
    token.userId === userRow.id;
  if (!ownsToken) {
    return NextResponse.json(
      { error: "Only the token deployer can create its agent" },
      { status: 403 },
    );
  }

  // One agent per token.
  const [existing] = await db
    .select({ id: agents.id })
    .from(agents)
    .where(eq(agents.tokenAddress, tokenAddress))
    .limit(1);
  if (existing) {
    return NextResponse.json({ agentId: existing.id, alreadyExists: true });
  }

  const buybackPercentRaw = Number(body.buybackPercent);
  const buybackPercent = Number.isFinite(buybackPercentRaw)
    ? Math.max(0, Math.min(100, Math.round(buybackPercentRaw)))
    : 0;

  const id = randomUUID();
  const buybackEnabled = !!body.buybackEnabled && buybackPercent > 0;
  const revenueWallet = String(body.revenueWalletAddress || wallet);

  // Deploy the x402 revenue split at agent creation (best-effort). The token is
  // already live, so a failure here is non-fatal — the agent row is still
  // created and the split can be provisioned later. Skipped if earnkit isn't
  // configured. NB: this is the x402 path; the LP-fee buyback is separate.
  let splitAddress: string | null = body.splitAddress || null;
  let buybackWalletAddress: string | null = body.buybackWalletAddress || null;
  if (earnkitSplitConfigured() && !splitAddress) {
    try {
      const result = await provisionAgentSplit({
        agentId: id,
        tokenAddress,
        developerWalletAddress: revenueWallet,
        buybackEnabled,
        buybackPercent,
        userEmail: body.creatorEmail || undefined,
      });
      splitAddress = result.splitAddress;
      buybackWalletAddress = result.buybackWalletAddress ?? buybackWalletAddress;
    } catch (err) {
      console.error(
        "[api/agents] x402 split provisioning failed (non-fatal):",
        err,
      );
    }
  }

  await db
    .insert(agents)
    .values({
      id,
      userId: userRow.id,
      tokenAddress,
      name: String(body.name).slice(0, 255),
      symbol: body.symbol ? String(body.symbol).slice(0, 20) : null,
      imageUrl: body.imageUrl || null,
      description: body.description || null,
      // Social identity is inherited from the token's VERIFIED record (set from
      // the deployer's Privy session), NOT the request body — otherwise a caller
      // could display someone else's Twitter/Farcaster on their agent.
      creatorFarcasterFid: token.creatorFarcasterFid ?? null,
      creatorFarcasterUsername: token.creatorFarcasterUsername || null,
      creatorTwitterHandle: token.creatorTwitterHandle || null,
      creatorTwitterUserId: token.creatorTwitterUserId || null,
      revenueWalletAddress: revenueWallet,
      splitAddress,
      buybackEnabled,
      buybackPercent,
      buybackWalletAddress,
      buybackConfigId: body.buybackConfigId || null,
      skills: Array.isArray(body.skills) ? body.skills : ["build-apps"],
      autonomousBuild: !!body.autonomousBuild,
    })
    .onConflictDoNothing({ target: agents.tokenAddress });

  // Scope the agent's skill API key to this coin so that apps the agent builds
  // inherit the token (project.token_address) and route x402 revenue to the
  // split. The key was created (unscoped) in the Capabilities step; we bind it
  // now that the coin exists. Best-effort, non-fatal — re-scopeable later.
  const minidevUrl = process.env.MINIDEV_INTERNAL_API_URL;
  const minidevKey = process.env.MINIDEV_INTERNAL_API_KEY;
  if (body.agentApiKeyId && minidevUrl && minidevKey) {
    try {
      await fetch(
        `${minidevUrl.replace(/\/$/, "")}/api/internal/keys/${encodeURIComponent(
          String(body.agentApiKeyId),
        )}/scope`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-api-key": minidevKey,
          },
          body: JSON.stringify({ walletAddress: wallet, tokenAddress }),
        },
      );
    } catch (err) {
      console.error("[api/agents] skill key scope failed (non-fatal):", err);
    }
  }

  return NextResponse.json({ agentId: id, splitAddress });
}
