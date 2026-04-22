import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * Gate a route to the creator of a deployed token.
 *
 * The "creator" is the wallet that originally deployed the token, tracked
 * server-side as `deployedTokens.originalAdmin`. Legacy rows may have
 * `originalAdmin` NULL — in that case we fall back to `tokenAdmin` (the
 * current on-chain admin). The pre-migration backfill sets
 * `originalAdmin = tokenAdmin` for all NULL rows before this helper goes
 * live, so the fallback path only trips if the backfill is skipped.
 *
 * Wallet comparison is case-insensitive. The Privy helper returns
 * `walletAddress` already lowercased.
 *
 * Usage:
 *   const authResult = await requireTokenCreator(req, tokenAddress);
 *   if (authResult instanceof NextResponse) return authResult; // 401 | 403 | 404
 *   const { privyUserId, walletAddress } = authResult;
 */
export async function requireTokenCreator(
  req: NextRequest,
  tokenAddress: string,
): Promise<
  | { privyUserId: string; walletAddress: string }
  | NextResponse
> {
  const authHeader = req.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = await db.query.deployedTokens.findFirst({
    where: sql`lower(${deployedTokens.tokenAddress}) = ${tokenAddress.toLowerCase()}`,
    columns: { userId: true, originalAdmin: true, tokenAdmin: true },
  });
  if (!token) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  const userWallet = privyUser.walletAddress; // already lowercased by helper
  const expectedAdmin = (token.originalAdmin ?? token.tokenAdmin)?.toLowerCase();
  if (!userWallet || !expectedAdmin || userWallet !== expectedAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return { privyUserId: privyUser.privyUserId, walletAddress: userWallet };
}
