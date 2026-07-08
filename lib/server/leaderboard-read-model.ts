import { desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, tokenApps, users } from "@/db/schema";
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

    // Batch-load token_apps rows for all tokens in the result so we can fan
    // each token out into one Leaderboard row per attached app. A token with
    // 2+ apps produces 2+ leaderboard rows sharing that token's economics.
    // Tokens with 0 token_apps rows get a single synthetic row from the
    // token's own fields so the board stays full during the rollout window.
    const tokenAddressesLower = rows.map((r) =>
      r.token.tokenAddress.toLowerCase(),
    );
    const appsByTokenLower = new Map<
      string,
      Array<{
        id: string;
        name: string;
        imageUrl: string | null;
        isPrimary: boolean;
        sortOrder: number;
      }>
    >();
    if (tokenAddressesLower.length > 0) {
      try {
        const appRows = await db
          .select({
            id: tokenApps.id,
            name: tokenApps.name,
            imageUrl: tokenApps.imageUrl,
            isPrimary: tokenApps.isPrimary,
            sortOrder: tokenApps.sortOrder,
            tokenAddressLower: sql<string>`lower(${tokenApps.tokenAddress})`,
          })
          .from(tokenApps)
          .where(
            inArray(
              sql`lower(${tokenApps.tokenAddress})`,
              tokenAddressesLower,
            ),
          )
          .orderBy(
            sql`${tokenApps.isPrimary} DESC`,
            sql`${tokenApps.sortOrder} ASC`,
            sql`${tokenApps.createdAt} ASC`,
          );
        for (const a of appRows) {
          const list = appsByTokenLower.get(a.tokenAddressLower) ?? [];
          list.push(a);
          appsByTokenLower.set(a.tokenAddressLower, list);
        }
      } catch (appErr) {
        console.warn(
          "[leaderboard-read-model] token_apps batch query failed — using legacy per-token rows:",
          appErr,
        );
      }
    }

    const results = await Promise.all(
      rows.map(async (row) => {
        const social = await getSocial(
          row.token.creatorFarcasterUsername,
          row.token.creatorTwitterHandle,
        );

        const avatar =
          row.user?.avatarUrl ||
          social?.avatarUrl ||
          undefined;

        const tokenInfo = {
          address: row.token.tokenAddress,
          symbol: row.token.symbol || "TOKEN",
          name: row.token.name || "Unknown Token",
          image: row.token.imageUrl || undefined,
          chainId: row.token.chainId ?? 8453,
        };
        const creator = {
          handle:
            row.token.creatorFarcasterUsername ||
            row.token.creatorTwitterHandle ||
            "anon",
          avatar,
          address: row.token.tokenAdmin || row.token.tokenAddress || "",
        };
        const metrics = {
          priceChange: {
            h1: 0,
            h6: 0,
            h24: parseFloat(row.token.cachedPriceChange24h || "0"),
          },
          volume: parseFloat(row.token.cachedVolume24h || "0"),
          marketCap: parseFloat(row.token.cachedMarketCap || "0"),
          revenue: parseFloat(row.token.duneRevenueCached || "0"),
        };

        const apps = appsByTokenLower.get(
          row.token.tokenAddress.toLowerCase(),
        ) ?? [];

        if (apps.length === 0) {
          return [
            {
              id: row.token.tokenAddress,
              name: tokenInfo.name,
              symbol: tokenInfo.symbol,
              image: tokenInfo.image,
              token: tokenInfo,
              creator,
              ...metrics,
            } satisfies Leaderboard,
          ];
        }
        return apps.map<Leaderboard>((app) => ({
          id: app.id,
          name: app.name,
          symbol: tokenInfo.symbol,
          image: app.imageUrl ?? tokenInfo.image,
          token: tokenInfo,
          creator,
          ...metrics,
        }));
      }),
    );
    return results.flat();
  } catch (error) {
    console.error("Error fetching leaderboard tokens:", error);
    return [];
  }
}
