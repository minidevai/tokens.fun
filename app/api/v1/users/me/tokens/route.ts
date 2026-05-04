import { NextRequest, NextResponse } from "next/server";
import { desc, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * GET /api/v1/users/me/tokens
 *
 * Returns the signed-in user's deployed tokens, newest first. Used by the
 * launchpad Import flow so creators can pick one of their existing coins
 * to attach a new app to (instead of deploying a fresh token every time).
 *
 * Match is permissive — a token counts as "mine" if any of:
 *   - its userId links to my users.id row
 *   - its tokenAdmin matches my wallet
 *   - its originalAdmin matches my wallet
 *
 * Because Crystals historically created a new users row per wallet but
 * tokens can be admin-transferred or deployed on behalf of a wallet.
 *
 * Response shape kept minimal — just what the dropdown needs. The caller
 * passes the token address back to the existing POST /apps endpoint,
 * which re-verifies creator on every mutation anyway.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser || !privyUser.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const walletLower = privyUser.walletAddress.toLowerCase();

  // Resolve user row by wallet. May not exist for a wallet that has never
  // created anything on tokens.fun — in that case only the admin-match
  // branch can produce hits.
  const [userRow] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.walletAddress, walletLower))
    .limit(1);

  const whereExpr = userRow
    ? or(
        eq(deployedTokens.userId, userRow.id),
        sql`lower(${deployedTokens.tokenAdmin}) = ${walletLower}`,
        sql`lower(${deployedTokens.originalAdmin}) = ${walletLower}`,
      )
    : or(
        sql`lower(${deployedTokens.tokenAdmin}) = ${walletLower}`,
        sql`lower(${deployedTokens.originalAdmin}) = ${walletLower}`,
      );

  const rows = await db
    .select({
      tokenAddress: deployedTokens.tokenAddress,
      name: deployedTokens.name,
      symbol: deployedTokens.symbol,
      imageUrl: deployedTokens.imageUrl,
      createdAt: deployedTokens.createdAt,
      isActive: deployedTokens.isActive,
    })
    .from(deployedTokens)
    .where(whereExpr)
    .orderBy(desc(deployedTokens.createdAt))
    .limit(50);

  // Filter out any soft-deleted tokens. isActive is nullable in the
  // schema (default true); treat null as active for backward compat.
  const active = rows.filter((r) => r.isActive !== false);

  return NextResponse.json({ tokens: active });
}
