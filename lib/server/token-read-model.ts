import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { getPlatformRevenue } from "@/lib/fees/read";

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
  return Number(token.feesGeneratedUsd || "0") || 0;
}

// MINI token is the platform's own coin — its displayed revenue is the platform
// revenue from fee_events (Clanker Platform-slot share), NOT the fees generated
// in MINI's own pool (feesGeneratedUsd), which are not revenue. The homepage
// Featured section overrides the same way; use this helper so the coin page,
// /app/[appId], and anywhere else rendering MINI stay consistent.
const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

/**
 * Resolve the figure to display for a token. Returns the cached per-token
 * gross fees generated for every token except MINI, where we substitute the
 * platform revenue from fee_events.
 *
 * Async because the MINI branch queries fee_events. On failure (or no data)
 * MINI shows 0 — never its own pool fees.
 */
export async function resolveDisplayRevenueUsd(
  token: typeof deployedTokens.$inferSelect,
): Promise<number> {
  const cached = getCachedRevenueUsd(token);
  if (token.tokenAddress.toLowerCase() !== MINI_TOKEN_ADDRESS) {
    return cached;
  }
  try {
    return (await getPlatformRevenue()).usd;
  } catch (err) {
    console.error("[token-read-model] Failed to read platform revenue:", err);
    return 0;
  }
}
