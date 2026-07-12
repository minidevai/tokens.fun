import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { requireTokenCreator } from "@/lib/auth/requireTokenCreator";
import { extractAgentKey, verifyAgentKey } from "@/lib/auth/verifyAgentKey";

/**
 * Gate a curation write to EITHER the coin's owner (Privy JWT) OR the agent
 * (`mk_` key). Ownership is re-verified server-side in both paths — the caller's
 * claimed identity is never trusted:
 *   - Owner: reuse requireTokenCreator (wallet === originalAdmin ?? tokenAdmin).
 *   - Agent: resolve the mk_ key via minidev, then require that the key is
 *     scoped to THIS coin (or its resolved wallet is this coin's admin).
 *
 * Usage:
 *   const auth = await requireAgentOrOwner(req, tokenAddress);
 *   if (auth instanceof NextResponse) return auth; // 401 | 403 | 404
 */
export interface AgentOrOwnerAuth {
  via: "owner" | "agent";
  walletAddress: string; // lowercased
  privyUserId?: string;
}

/** The wallet allowed to administer a coin (originalAdmin, else tokenAdmin). */
async function tokenAdminWallet(tokenAddress: string): Promise<string | null> {
  const token = await db.query.deployedTokens.findFirst({
    where: sql`lower(${deployedTokens.tokenAddress}) = ${tokenAddress.toLowerCase()}`,
    columns: { originalAdmin: true, tokenAdmin: true },
  });
  if (!token) return null;
  return (token.originalAdmin ?? token.tokenAdmin)?.toLowerCase() ?? null;
}

export async function requireAgentOrOwner(
  req: NextRequest,
  tokenAddress: string,
): Promise<AgentOrOwnerAuth | NextResponse> {
  const authHeader = req.headers.get("authorization");

  // Agent path — only when the bearer is an mk_ key. Otherwise fall through to
  // the owner (Privy) path so a normal user token isn't rejected here.
  if (extractAgentKey(authHeader)) {
    const verified = await verifyAgentKey(authHeader);
    if (!verified) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const target = tokenAddress.toLowerCase();
    const scopedToThisCoin = verified.tokenAddress === target;
    const admin = await tokenAdminWallet(tokenAddress);
    const walletIsAdmin = !!admin && verified.walletAddress === admin;
    if (!scopedToThisCoin && !walletIsAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return { via: "agent", walletAddress: verified.walletAddress };
  }

  // Owner path (Privy JWT).
  const owner = await requireTokenCreator(req, tokenAddress);
  if (owner instanceof NextResponse) return owner;
  return {
    via: "owner",
    walletAddress: owner.walletAddress,
    privyUserId: owner.privyUserId,
  };
}
