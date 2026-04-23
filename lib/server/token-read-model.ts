import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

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
  return (
    Number(
      token.dopplerCollectedRevenueUsd || token.duneRevenueCached || "0",
    ) || 0
  );
}

// MINI token is the platform's own coin — its displayed revenue should be
// the total across all tokens launched on tokens.fun (computed upstream via
// Dune query 6817924), not the per-wallet revenue cached on the row. The
// homepage Featured section already overrides this way; use this helper so
// the coin page, /app/[appId], and anywhere else rendering MINI's revenue
// stay consistent instead of silently showing $0.
const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

/**
 * Resolve the revenue value to display for a token. Falls back to the
 * cached per-row value for every token except MINI, where we substitute
 * the total platform revenue (aggregate from Dune).
 *
 * Async because fetching the platform total hits Dune. Dune fetch failures
 * are swallowed and we fall back to the cached value.
 */
export async function resolveDisplayRevenueUsd(
  token: typeof deployedTokens.$inferSelect,
): Promise<number> {
  const cached = getCachedRevenueUsd(token);
  if (token.tokenAddress.toLowerCase() !== MINI_TOKEN_ADDRESS) {
    return cached;
  }
  try {
    // Dynamic import so non-MINI pages aren't importing the Dune module
    // just to read the cached value.
    const { getTotalPlatformRevenue } = await import("@/lib/dune-revenue");
    const platform = await getTotalPlatformRevenue();
    return platform > 0 ? platform : cached;
  } catch {
    return cached;
  }
}
