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
