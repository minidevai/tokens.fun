import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * POST /api/v1/tokens/import
 *
 * Imports an existing on-chain token into Crystals' deployed_tokens
 * table so that apps can be attached to it. Same shape MINI uses
 * (tokenSource='external'). Metadata (name/symbol/image/pool) is
 * resolved from DexScreener, which covers Clanker, doppler, and any
 * Base-chain token that has at least one DEX pool.
 *
 * Auth & trust model:
 *   - Privy JWT required.
 *   - The caller's wallet is recorded as tokenAdmin + originalAdmin on
 *     the row. Ownership is NOT verified on-chain — this is the same
 *     trust model the seed script uses for MINI. Consequence: the
 *     wallet that imports a token gets creator-only rights via
 *     requireTokenCreator (can add/edit/delete apps under it); a
 *     different wallet cannot take over the same token row.
 *   - Already-imported tokens are returned as-is (idempotent). We do
 *     NOT reassign ownership on repeat imports — first-come-first-
 *     served prevents a later caller from hijacking control.
 *   - isVerified stays false. Downstream UI can render an "unverified"
 *     badge if it wants to warn viewers.
 *
 * Body: { tokenAddress: string }
 * Returns: { tokenAddress, name, symbol, imageUrl, alreadyExisted }
 */

type DexScreenerPair = {
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string };
  info?: { imageUrl?: string };
  pairAddress?: string;
  chainId?: string;
  liquidity?: { usd?: number };
};

async function fetchDexScreenerMetadata(address: string): Promise<{
  name: string;
  symbol: string;
  imageUrl: string | null;
  poolId: string | null;
} | null> {
  try {
    const res = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${address}`,
      { next: { revalidate: 60 } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { pairs?: DexScreenerPair[] };

    // Pick the Base-chain pair with the highest liquidity. DexScreener
    // returns pairs across every chain the token exists on; we only
    // care about Base.
    const basePairs = (data.pairs ?? []).filter(
      (p) => p.chainId === "base" &&
        p.baseToken?.address?.toLowerCase() === address.toLowerCase(),
    );
    if (basePairs.length === 0) return null;
    basePairs.sort(
      (a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0),
    );
    const best = basePairs[0];

    return {
      name: best.baseToken?.name ?? "Imported token",
      symbol: best.baseToken?.symbol ?? "TOKEN",
      imageUrl: best.info?.imageUrl ?? null,
      poolId: best.pairAddress ?? null,
    };
  } catch (err) {
    console.warn("[tokens/import] DexScreener fetch failed:", err);
    return null;
  }
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser || !privyUser.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { tokenAddress?: unknown };
  try {
    body = (await request.json()) as { tokenAddress?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const addr = typeof body.tokenAddress === "string" ? body.tokenAddress.trim() : "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    return NextResponse.json(
      { error: "tokenAddress must be a 0x-prefixed 40-char hex address" },
      { status: 400 },
    );
  }

  const walletLower = privyUser.walletAddress.toLowerCase();

  // Idempotency — if the token is already imported, return the existing
  // row without touching ownership. First-import-wins prevents a second
  // caller from hijacking control.
  const existing = await db.query.deployedTokens.findFirst({
    where: sql`lower(${deployedTokens.tokenAddress}) = ${addr.toLowerCase()}`,
    columns: {
      tokenAddress: true,
      name: true,
      symbol: true,
      imageUrl: true,
    },
  });
  if (existing) {
    return NextResponse.json({
      tokenAddress: existing.tokenAddress,
      name: existing.name,
      symbol: existing.symbol,
      imageUrl: existing.imageUrl,
      alreadyExisted: true,
    });
  }

  // Resolve on-chain metadata. If DexScreener has no Base-chain pair for
  // this token we can't surface a useful preview so we refuse. We could
  // fall back to an RPC eth_call for ERC20 name/symbol later.
  const meta = await fetchDexScreenerMetadata(addr);
  if (!meta) {
    return NextResponse.json(
      {
        error:
          "Could not find this token on Base via DexScreener. Confirm the address and that the token has at least one pool.",
      },
      { status: 404 },
    );
  }

  // Resolve the users row for this wallet, creating a placeholder if the
  // caller has never deployed anything on Crystals before. The placeholder
  // shape matches what /api/internal/idea does for first-time creators.
  let [userRow] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.walletAddress, walletLower))
    .limit(1);
  if (!userRow) {
    const [created] = await db
      .insert(users)
      .values({
        id: `wallet_${walletLower}`,
        walletAddress: walletLower,
        displayName: `${walletLower.slice(0, 8)}...`,
      })
      .returning({ id: users.id });
    userRow = created;
  }

  // Insert the deployed_tokens row. Minimum-viable field set — we don't
  // have real on-chain deployment details (tx hash, block number), so
  // those are synthesized. tokenSource='external' is the same marker
  // MINI uses; downstream code already branches on it.
  try {
    const [inserted] = await db
      .insert(deployedTokens)
      .values({
        id: `imported_${addr.toLowerCase()}`,
        userId: userRow.id,
        tokenAddress: addr,
        name: meta.name,
        symbol: meta.symbol,
        imageUrl: meta.imageUrl,
        txHash: `imported:${addr.toLowerCase()}`,
        deployerAddress: walletLower,
        tokenAdmin: walletLower,
        originalAdmin: walletLower,
        poolId: meta.poolId,
        tokenSource: "external",
        isActive: true,
        isVerified: false,
      })
      .returning({
        tokenAddress: deployedTokens.tokenAddress,
        name: deployedTokens.name,
        symbol: deployedTokens.symbol,
        imageUrl: deployedTokens.imageUrl,
      });
    return NextResponse.json({ ...inserted, alreadyExisted: false });
  } catch (err) {
    console.error("[tokens/import] insert failed:", err);
    return NextResponse.json(
      { error: "Failed to save imported token" },
      { status: 500 },
    );
  }
}
