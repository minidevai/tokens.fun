import { desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, tokenApps, users } from "@/db/schema";
import { getSocialProfileByIds } from "@/lib/social-profile";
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
          ? desc(sql`COALESCE(${deployedTokens.dopplerCollectedRevenueUsd}::numeric, 0)`)
          : desc(sql`COALESCE(${deployedTokens.cachedVolume24h}::numeric, 0)`);

    const rows = await db
      .select({ token: deployedTokens, user: users })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(whereClause)
      .orderBy(orderByExpr)
      .limit(limit);

    const socialCache = new Map<
      string,
      ReturnType<typeof getSocialProfileByIds>
    >();

    // Resolve creator socials from Privy by the *immutable* Twitter subject /
    // Farcaster FID so renamed handles never render stale and avatars load
    // reliably. Stored handles are passed only as a fallback. Deduped per
    // distinct creator, so a 100-row board makes at most a handful of Privy
    // calls.
    const getSocial = (opts: {
      farcasterFid?: number | null;
      farcasterUsername?: string | null;
      twitterSubject?: string | null;
      twitterHandle?: string | null;
    }) => {
      const key = [
        opts.farcasterFid ?? "",
        opts.twitterSubject ?? "",
        opts.farcasterUsername ?? "",
        opts.twitterHandle ?? "",
      ].join("|");

      if (key === "|||") {
        return Promise.resolve(null);
      }

      if (!socialCache.has(key)) {
        socialCache.set(key, getSocialProfileByIds(opts));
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
        const social = await getSocial({
          farcasterFid: row.token.creatorFarcasterFid,
          farcasterUsername: row.token.creatorFarcasterUsername,
          twitterSubject: row.token.creatorTwitterUserId,
          twitterHandle: row.token.creatorTwitterHandle,
        });

        // Prefer the freshly-resolved Privy avatar/handle; fall back to the
        // (possibly stale) values stored on the user/token rows.
        const avatar =
          social?.avatarUrl ||
          row.user?.avatarUrl ||
          undefined;

        const tokenInfo = {
          address: row.token.tokenAddress,
          symbol: row.token.symbol || "TOKEN",
          name: row.token.name || "Unknown Token",
          image: row.token.imageUrl || undefined,
        };
        const creator = {
          handle:
            social?.farcaster?.username ||
            social?.twitter?.username ||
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
          revenue: parseFloat(row.token.dopplerCollectedRevenueUsd || "0"),
        };

        const apps = appsByTokenLower.get(
          row.token.tokenAddress.toLowerCase(),
        ) ?? [];

        // Agent coins never fan out into per-app rows — the leaderboard row
        // is the AGENT (name/image, click → /agent/<addr>); its apps live on
        // the agent page.
        const isAgent = !!row.token.isAgentToken;
        if (isAgent || apps.length === 0) {
          return [
            {
              id: row.token.tokenAddress,
              name: tokenInfo.name,
              symbol: tokenInfo.symbol,
              image: tokenInfo.image,
              token: tokenInfo,
              creator,
              isAgent,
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
