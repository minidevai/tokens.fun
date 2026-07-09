import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { sumLedgerRevenueUsd } from "@/lib/revenue-ledger";

export async function getTokenWithUserByAddress(contractAddress: string) {
  const rows = await db
    .select({ token: deployedTokens, user: users })
    .from(deployedTokens)
    .leftJoin(users, eq(deployedTokens.userId, users.id))
    .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${contractAddress})`)
    .limit(1);

  return rows[0] ?? null;
}

export function getCachedMarketSnapshot(
  token: typeof deployedTokens.$inferSelect,
) {
  return {
    marketCap: Number(token.cachedMarketCap || "0"),
    volume24h: Number(token.cachedVolume24h || "0"),
    priceChange24h: Number(token.cachedPriceChange24h || "0"),
    priceUsd: Number(token.cachedPriceUsd || "0"),
    liquidityUsd: Number(token.cachedLiquidityUsd || "0"),
  };
}

export function getCachedRevenueUsd(token: typeof deployedTokens.$inferSelect) {
  return Number(token.dopplerCollectedRevenueUsd || "0") || 0;
}

// MINI token is the platform's own coin — its displayed revenue should be
// the total across all tokens launched on tokens.fun (sum of each token's
// Doppler-collected fee revenue), not the per-row revenue cached on the MINI
// row. The homepage Featured section already overrides this way; use this
// helper so the coin page, /app/[appId], and anywhere else rendering MINI's
// revenue stay consistent instead of silently showing $0.
const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

/**
 * Resolve the revenue value to display for a token. Returns the cached
 * per-row Doppler revenue for every token except MINI, where we substitute
 * the platform total (sum of all non-MINI tokens' Doppler revenue).
 *
 * Async because the MINI branch runs an aggregate query. Failures fall back
 * to the cached value.
 */
export async function resolveDisplayRevenueUsd(
  token: typeof deployedTokens.$inferSelect,
): Promise<number> {
  const cached = getCachedRevenueUsd(token);
  if (token.tokenAddress.toLowerCase() !== MINI_TOKEN_ADDRESS) {
    return cached;
  }
  const ledger = await sumLedgerRevenueUsd();
  if (ledger != null) return ledger > 0 ? ledger : cached;
  try {
    const rows = await db
      .select({
        total: sql<string>`COALESCE(SUM(CASE WHEN LOWER(${deployedTokens.tokenAddress}) <> ${MINI_TOKEN_ADDRESS} THEN ${deployedTokens.dopplerCollectedRevenueUsd}::numeric ELSE 0 END), 0)`,
      })
      .from(deployedTokens);
    const platform = Number(rows[0]?.total || 0);
    return platform > 0 ? platform : cached;
  } catch {
    return cached;
  }
}
