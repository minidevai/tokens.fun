import { desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { getSocialProfile } from "@/lib/social-profile";
import type { Leaderboard } from "@/types/leaderboard";

type LeaderboardOptions = {
  limit?: number;
  isAgentToken?: boolean;
  sortBy?: "volume" | "marketCap" | "revenue";
};

export async function getLeaderboardTokens({
  limit = 100,
  isAgentToken,
  sortBy = "volume",
}: LeaderboardOptions = {}): Promise<Leaderboard[]> {
  try {
    let whereClause = undefined;

    if (isAgentToken !== undefined) {
      whereClause = isAgentToken
        ? eq(deployedTokens.isAgentToken, true)
        : or(
            eq(deployedTokens.isAgentToken, false),
            isNull(deployedTokens.isAgentToken),
          );
    }

    const orderByExpr =
      sortBy === "marketCap"
        ? desc(sql`COALESCE(${deployedTokens.cachedMarketCap}::numeric, 0)`)
        : sortBy === "revenue"
          ? desc(sql`COALESCE(${deployedTokens.duneRevenueCached}::numeric, 0)`)
          : desc(sql`COALESCE(${deployedTokens.cachedVolume24h}::numeric, 0)`);

    const rows = await db
      .select({ token: deployedTokens, user: users })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(whereClause)
      .orderBy(orderByExpr)
      .limit(limit);

    const socialCache = new Map<string, ReturnType<typeof getSocialProfile>>();

    const getSocial = (
      farcasterUsername?: string | null,
      twitterHandle?: string | null,
    ) => {
      const key = `${farcasterUsername || ""}|${twitterHandle || ""}`;

      if (key === "|") {
        return Promise.resolve(null);
      }

      if (!socialCache.has(key)) {
        socialCache.set(
          key,
          getSocialProfile(farcasterUsername, twitterHandle),
        );
      }

      return socialCache.get(key)!;
    };

    return Promise.all(
      rows.map(async (row) => {
        const social = await getSocial(
          row.token.creatorFarcasterUsername,
          row.token.creatorTwitterHandle,
        );

        const avatar =
          social?.avatarUrl ||
          row.user?.avatarUrl ||
          row.token.imageUrl ||
          undefined;

        return {
          id: row.token.tokenAddress,
          name: row.token.name || "Unknown Token",
          symbol: row.token.symbol || "TOKEN",
          image: row.token.imageUrl || undefined,
          creator: {
            handle:
              row.token.creatorFarcasterUsername ||
              row.token.creatorTwitterHandle ||
              "anon",
            avatar,
            address: row.token.tokenAdmin || row.token.tokenAddress || "",
          },
          priceChange: {
            h1: 0,
            h6: 0,
            h24: parseFloat(row.token.cachedPriceChange24h || "0"),
          },
          volume: parseFloat(row.token.cachedVolume24h || "0"),
          marketCap: parseFloat(row.token.cachedMarketCap || "0"),
          revenue: parseFloat(row.token.duneRevenueCached || "0"),
        } satisfies Leaderboard;
      }),
    );
  } catch (error) {
    console.error("Error fetching leaderboard tokens:", error);
    return [];
  }
}
