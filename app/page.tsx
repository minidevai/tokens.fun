import Footer from "@/components/layout/Footer";
import Header from "@/components/home/Header";
import BuilderCampaign from "@/components/home/BuilderCampaign";
import EconomyProofBand from "@/components/home/EconomyProofBand";
import Navbar from "@/components/layout/NavBar";
import { CardData } from "@/types/card";
import { Leaderboard } from "@/types/leaderboard";
import { db } from "@/db";
import { deployedTokens, tokenApps, users, agents } from "@/db/schema";
import { desc, eq, and, or, isNull, inArray, sql } from "drizzle-orm";
import {
  getSocialProfileByIds,
  pickCreatorAvatar,
  type CombinedProfileData,
} from "@/lib/social-profile";
import HomeChainBody from "@/components/home/HomeChainBody";
import { sumLedgerRevenueUsd } from "@/lib/revenue-ledger";
import { buildHomeEconomyProof } from "@/lib/home/economyProof";

// ISR: revalidate every 60 seconds — home page reads from cached DB columns so
// data is already bounded-stale by design. Full CDN caching benefit applies.
export const revalidate = 60;

// Helper to format money
const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

// MINI is the platform's own token; excluded from platform-wide aggregates.
const MINI_ADDRESS_LC = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

// Platform revenue = sum of every launched token's Doppler-collected swap-fee
// revenue (USD), excluding MINI. Replaces the removed Dune aggregate; MINI's
// card shows this platform total instead of its own per-row value.
async function getPlatformRevenueUsd(): Promise<number> {
  // Prefer the append-only revenue ledger (survives token deletion). Fall back
  // to the live sum over deployed_tokens when the ledger isn't seeded yet, so
  // behavior is identical to before until the ledger is populated.
  const ledger = await sumLedgerRevenueUsd();
  if (ledger != null) return ledger;
  try {
    const rows = await db
      .select({
        total: sql<string>`COALESCE(SUM(CASE WHEN LOWER(${deployedTokens.tokenAddress}) <> ${MINI_ADDRESS_LC} THEN ${deployedTokens.dopplerCollectedRevenueUsd}::numeric ELSE 0 END), 0)`,
      })
      .from(deployedTokens);
    return Number(rows[0]?.total || 0);
  } catch (err) {
    console.error("[Home] Failed to compute platform revenue:", err);
    return 0;
  }
}

async function getHomeEconomyCounts(): Promise<{
  earningTokenCount: number;
  shippedAppCount: number;
  buybackAgentCount: number;
}> {
  try {
    const [earningRows, shippedRows, buybackRows] = await Promise.all([
      db
        .select({
          total: sql<string>`COUNT(*)`,
        })
        .from(deployedTokens)
        .where(
          sql`LOWER(${deployedTokens.tokenAddress}) <> ${MINI_ADDRESS_LC}
            AND COALESCE(${deployedTokens.dopplerCollectedRevenueUsd}::numeric, 0) > 0`,
        ),
      db
        .select({
          total: sql<string>`COUNT(*)`,
        })
        .from(tokenApps)
        .where(
          sql`${tokenApps.isLive} = true
            OR ${tokenApps.minidevBuildStatus} IN ('live', 'completed', 'preview_ready')`,
        ),
      db
        .select({
          total: sql<string>`COUNT(*)`,
        })
        .from(agents)
        .where(
          sql`${agents.buybackEnabled} = true
            AND COALESCE(${agents.buybackPercent}, 0) > 0`,
        ),
    ]);

    return {
      earningTokenCount: Number(earningRows[0]?.total || 0),
      shippedAppCount: Number(shippedRows[0]?.total || 0),
      buybackAgentCount: Number(buybackRows[0]?.total || 0),
    };
  } catch (err) {
    console.warn("[Home] Failed to compute economy proof counts:", err);
    return { earningTokenCount: 0, shippedAppCount: 0, buybackAgentCount: 0 };
  }
}

// Fetch tokens deployed by us from our database — uses cached market data (no DexScreener calls)
async function getOurTokens(
  limit: number = 20,
  isAgentToken?: boolean,
  revenueMap?: Map<string, number>,
  sortBy: "volume" | "marketCap" | "recent" = "volume",
): Promise<CardData[]> {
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

    // Sort by cached market data columns instead of createdAt
    const orderByClause =
      sortBy === "volume"
        ? desc(sql`COALESCE(${deployedTokens.cachedVolume24h}::numeric, 0)`)
        : sortBy === "marketCap"
          ? desc(sql`COALESCE(${deployedTokens.cachedMarketCap}::numeric, 0)`)
          : desc(deployedTokens.createdAt);

    const tokens = await db
      .select({ token: deployedTokens, user: users })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(whereClause)
      .orderBy(orderByClause)
      .limit(limit);

    // Use cached market data — no per-token DexScreener calls
    const tokensWithSocial = await Promise.all(
      tokens.map(async (row) => {
        const social = await getSocialProfileByIds({
          farcasterFid: row.token.creatorFarcasterFid,
          farcasterUsername: row.token.creatorFarcasterUsername,
          twitterSubject: row.token.creatorTwitterUserId,
          twitterHandle: row.token.creatorTwitterHandle,
        });

        const mcap = parseFloat(row.token.cachedMarketCap || "0");
        const vol = parseFloat(row.token.cachedVolume24h || "0");
        const change = parseFloat(row.token.cachedPriceChange24h || "0");
        const revenue = parseFloat(row.token.dopplerCollectedRevenueUsd || "0");

        const creatorAvatar = pickCreatorAvatar(row.user?.avatarUrl, social);
        const displayHandle =
          social?.farcaster?.username ||
          social?.twitter?.username ||
          row.token.creatorFarcasterUsername ||
          row.token.creatorTwitterHandle ||
          "";

        return {
          id: row.token.tokenAddress,
          position: 0,
          appName: row.token.name || "Unknown Token",
          symbol: row.token.symbol || "TOKEN",
          tokenAddress: row.token.tokenAddress,
          poolAddress: row.token.poolId || undefined,
          authorHandle: displayHandle,
          authorAvatar: creatorAvatar,
          tokenImage: row.token.imageUrl || undefined,
          description: row.token.description || "Deployed with Minidev",
          stats: [
            { id: "mktcap", label: "Market Cap", value: formatMoney(mcap) },
            { id: "24h", label: "Volume", value: formatMoney(vol) },
            {
              id: "24h△",
              label: "24h Change",
              value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%`,
            },
            {
              id: "revenue",
              label: "Fees",
              value: revenue > 0 ? formatMoney(revenue) : "$0",
            },
          ],
          creatorFarcasterUsername:
            row.token.creatorFarcasterUsername || undefined,
          creatorTwitterHandle: row.token.creatorTwitterHandle || undefined,
          creatorAvatar: creatorAvatar,
          farcasterAvatarUrl: creatorAvatar,
          twitterAvatarUrl: creatorAvatar,
          marketData: {
            marketCap: mcap,
            volume: { h24: vol },
            priceChange: { h24: change },
          },
          tokenAdmin: row.token.tokenAdmin,
          revenue: revenue,
        } as CardData;
      }),
    );

    return tokensWithSocial;
  } catch (error) {
    console.error("Error fetching our tokens:", error);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Lean leaderboard fetch — reads from DB and fetches social avatars efficiently.
// Uses a deduplication map so if a single creator deployed 20 tokens, we only
// hit the social API once instead of 20 times.
// ---------------------------------------------------------------------------
async function getLeaderboardTokens(
  limit: number = 100,
  sortBy: "volume" | "marketCap" | "revenue" = "volume",
  // Omit to include ALL chains (the home page merges Base + Robinhood into one list).
  chainId?: number,
): Promise<Leaderboard[]> {
  try {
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
      .where(chainId != null ? eq(deployedTokens.chainId, chainId) : undefined)
      .orderBy(orderByExpr)
      .limit(limit);

    // Batch-load token_apps for all tokens in the result so we can fan each
    // token out into one leaderboard row per attached app. Fallback to a
    // single legacy-synthetic row when a token has no token_apps rows yet.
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
            inArray(sql`lower(${tokenApps.tokenAddress})`, tokenAddressesLower),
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
          "[homepage leaderboard] token_apps query failed — falling back to per-token rows:",
          appErr,
        );
      }
    }

    // Deduplicate social fetches across the 100 tokens
    const socialCache = new Map<string, Promise<CombinedProfileData | null>>();
    const getSocial = (opts: {
      farcasterFid?: number | null;
      farcasterUsername?: string | null;
      twitterSubject?: string | null;
      twitterHandle?: string | null;
    }) => {
      const key = [
        opts.farcasterFid ?? "",
        opts.farcasterUsername ?? "",
        opts.twitterSubject ?? "",
        opts.twitterHandle ?? "",
      ].join("|");
      if (key === "|||") return Promise.resolve(null);
      if (!socialCache.has(key)) socialCache.set(key, getSocialProfileByIds(opts));
      return socialCache.get(key);
    };

    const leaderboardRows = await Promise.all(
      rows.map(async (row) => {
        const social = await getSocial({
          farcasterFid: row.token.creatorFarcasterFid,
          farcasterUsername: row.token.creatorFarcasterUsername,
          twitterSubject: row.token.creatorTwitterUserId,
          twitterHandle: row.token.creatorTwitterHandle,
        });

        const mcap = parseFloat(row.token.cachedMarketCap || "0");
        const vol = parseFloat(row.token.cachedVolume24h || "0");
        const change = parseFloat(row.token.cachedPriceChange24h || "0");
        // Per-token revenue is Doppler-collected fee revenue. MINI's row gets
        // overridden to the platform total in applyMiniOverride() below.
        const revenue = parseFloat(row.token.dopplerCollectedRevenueUsd || "0");

        const avatar = pickCreatorAvatar(row.user?.avatarUrl, social);

        // Privy already returns the 400px avatar; keep a defensive upgrade for
        // any legacy `_normal` twitter URL that slips through the fallback path.
        const resolvedTwitterAvatar = social?.twitter?.avatarUrl?.includes(
          "twimg.com",
        )
          ? social.twitter.avatarUrl.replace("_normal.", "_400x400.")
          : social?.twitter?.avatarUrl;

        const tokenInfo = {
          address: row.token.tokenAddress,
          symbol: row.token.symbol || "TOKEN",
          name: row.token.name || "Unknown Token",
          image: row.token.imageUrl || undefined,
          chainId: row.token.chainId,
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
          twitterAvatar: resolvedTwitterAvatar,
        };
        const metrics = {
          priceChange: { h1: 0, h6: 0, h24: change },
          volume: vol,
          marketCap: mcap,
          revenue,
        };

        const apps =
          appsByTokenLower.get(row.token.tokenAddress.toLowerCase()) ?? [];

        // Agent coins are ONE leaderboard entry — the agent itself (Builder),
        // not a row per app it built. Its apps live on the agent page. Fanning
        // out would make the agent wear its app's name (2026-07-17).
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

    const flat: Leaderboard[] = leaderboardRows.flat();

    // Mark agent coins (tokens with a first-class `agents` row) so the
    // leaderboard links route them to /agent/[address]. Single IN-query over
    // the addresses on this page; non-agent tokens fall through to coin/app.
    try {
      const addrs = Array.from(
        new Set(flat.map((r) => r.token.address.toLowerCase())),
      );
      if (addrs.length > 0) {
        const agentRows = await db
          .select({ tokenAddress: agents.tokenAddress })
          .from(agents)
          .where(inArray(sql`lower(${agents.tokenAddress})`, addrs));
        const agentSet = new Set(
          agentRows.map((a) => a.tokenAddress.toLowerCase()),
        );
        for (const r of flat) {
          if (agentSet.has(r.token.address.toLowerCase())) r.isAgent = true;
        }
      }
    } catch (e) {
      console.warn("[leaderboard] agent flag lookup failed:", e);
    }

    return flat;
  } catch (error) {
    console.error("Error fetching leaderboard tokens:", error);
    return [];
  }
}

// Build one chain's home payload (featured cards + 3 leaderboards). Called once
// per supported chain so the toggle can swap between identical UIs, just filtered.
async function getHomeData(chainId: number | undefined, totalPlatformRevenue: number) {
  const miniAddress = "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";

  const [rowsByVolume, rowsByMarketCap, rowsByRevenue] = await Promise.all([
    getLeaderboardTokens(100, "volume", chainId),
    getLeaderboardTokens(100, "marketCap", chainId),
    getLeaderboardTokens(100, "revenue", chainId),
  ]);

  // Post-fan-out: Leaderboard.id is the APP id (uuid), not the token
  // address. Match on token.token.address so every app row on the MINI
  // token gets the platform-total override, not zero. Also format the
  // stats map value for consistency with the featured card's formatter.
  const applyMiniOverride = (rows: Leaderboard[]) =>
    rows.map((row) =>
      row.token.address.toLowerCase() === miniAddress.toLowerCase() &&
      totalPlatformRevenue > 0
        ? { ...row, revenue: totalPlatformRevenue }
        : row,
    );

  const tokensByVolume = applyMiniOverride(rowsByVolume);
  const tokensByMarketCap = applyMiniOverride(rowsByMarketCap);
  const tokensByRevenue = applyMiniOverride(rowsByRevenue);

  // ----- Featured section (social fetches only for these ~8 tokens) ----------
  // Fetch featured rows from DB, then enrich with social profiles.
  // This is intentionally separate and can afford the extra latency since
  // featured is a curated small set.
  // Post multi-app: we fan out each featured token into one card per attached
  // app. A token with 2+ apps produces 2+ featured cards; tokens without any
  // token_apps rows fall back to a single synthetic card so they still show.
  const featuredRows = await db
    .select({ token: deployedTokens, user: users })
    .from(deployedTokens)
    .leftJoin(users, eq(deployedTokens.userId, users.id))
    .where(
      chainId != null
        ? and(eq(deployedTokens.isFeatured, true), eq(deployedTokens.chainId, chainId))
        : eq(deployedTokens.isFeatured, true),
    );

  // Batch-load token_apps for all featured tokens. Done once up front so we
  // don't N+1 per token.
  const featuredAddressesLower = featuredRows.map((r) =>
    r.token.tokenAddress.toLowerCase(),
  );
  // Agent coins never fan out into per-app cards — the featured card is the
  // AGENT (name, image, click → /agent/<addr>); its apps live on that page.
  let agentAddressesLower = new Set<string>();
  try {
    const agentRows = await db
      .select({ tokenAddress: agents.tokenAddress })
      .from(agents);
    agentAddressesLower = new Set(
      agentRows.map((r) => r.tokenAddress.toLowerCase()),
    );
  } catch {
    /* agents table missing → no agent cards, fan-out behaves as before */
  }

  const featuredAppsByTokenLower = new Map<
    string,
    Array<{
      id: string;
      name: string;
      imageUrl: string | null;
      description: string | null;
      url: string;
      isPrimary: boolean;
      sortOrder: number;
    }>
  >();
  if (featuredAddressesLower.length > 0) {
    try {
      const appRows = await db
        .select({
          id: tokenApps.id,
          name: tokenApps.name,
          imageUrl: tokenApps.imageUrl,
          description: tokenApps.description,
          url: tokenApps.url,
          isPrimary: tokenApps.isPrimary,
          sortOrder: tokenApps.sortOrder,
          tokenAddressLower: sql<string>`lower(${tokenApps.tokenAddress})`,
        })
        .from(tokenApps)
        .where(
          inArray(
            sql`lower(${tokenApps.tokenAddress})`,
            featuredAddressesLower,
          ),
        )
        .orderBy(
          sql`${tokenApps.isPrimary} DESC`,
          sql`${tokenApps.sortOrder} ASC`,
          sql`${tokenApps.createdAt} ASC`,
        );
      for (const a of appRows) {
        const list = featuredAppsByTokenLower.get(a.tokenAddressLower) ?? [];
        list.push(a);
        featuredAppsByTokenLower.set(a.tokenAddressLower, list);
      }
    } catch (err) {
      console.warn(
        "[homepage featured] token_apps fan-out failed — rendering per-token only:",
        err,
      );
    }
  }

  // Enrich featured tokens with social profiles in parallel, then fan out
  // each token into one or more app-centric cards.
  const featuredCardsNested: CardData[][] = await Promise.all(
    featuredRows.map(async (row) => {
      const social = await getSocialProfileByIds({
        farcasterFid: row.token.creatorFarcasterFid,
        farcasterUsername: row.token.creatorFarcasterUsername,
        twitterSubject: row.token.creatorTwitterUserId,
        twitterHandle: row.token.creatorTwitterHandle,
      });
      const mcap = parseFloat(row.token.cachedMarketCap || "0");
      const vol = parseFloat(row.token.cachedVolume24h || "0");
      const change = parseFloat(row.token.cachedPriceChange24h || "0");
      const isMini =
        row.token.tokenAddress.toLowerCase() === miniAddress.toLowerCase();
      const rawRevenue = parseFloat(row.token.dopplerCollectedRevenueUsd || "0");
      const revenue =
        isMini && totalPlatformRevenue > 0 ? totalPlatformRevenue : rawRevenue;

      const creatorAvatar = pickCreatorAvatar(row.user?.avatarUrl, social);
      const displayHandle =
        social?.farcaster?.username ||
        social?.twitter?.username ||
        row.token.creatorFarcasterUsername ||
        row.token.creatorTwitterHandle ||
        "";

      const sharedFields = {
        position: 0,
        symbol: row.token.symbol || "TOKEN",
        tokenAddress: row.token.tokenAddress,
        chainId: row.token.chainId, // drives the chain badge (Base vs Robinhood)
        poolAddress: row.token.poolId || undefined,
        authorHandle: displayHandle,
        authorAvatar: creatorAvatar,
        stats: [
          {
            id: "revenue",
            label: "Fees",
            value: revenue > 0 ? formatMoney(revenue) : "$0",
          },
          { id: "mktcap", label: "Market Cap", value: formatMoney(mcap) },
          { id: "24h", label: "Volume", value: formatMoney(vol) },
          {
            id: "24h△",
            label: "24h Change",
            value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%`,
          },
        ],
        creatorFarcasterUsername:
          row.token.creatorFarcasterUsername || undefined,
        creatorTwitterHandle: row.token.creatorTwitterHandle || undefined,
        creatorAvatar,
        farcasterAvatarUrl: creatorAvatar,
        twitterAvatarUrl: creatorAvatar,
        // Builder avatars on featured cards link to our own profile page,
        // not to Farcaster/Twitter. Keyed by tokenAdmin so public profiles
        // can be linked even when the builder hasn't connected socials.
        builderHref: row.token.tokenAdmin
          ? `/profile/${row.token.tokenAdmin}`
          : undefined,
      };

      const apps =
        featuredAppsByTokenLower.get(row.token.tokenAddress.toLowerCase()) ??
        [];

      // Agent coins OR tokens with no apps yet → a single token-level card.
      // Agents keep their own identity (the apps belong on the agent page);
      // clicking an agent card goes to /agent/<addr>.
      const isAgentToken = agentAddressesLower.has(
        row.token.tokenAddress.toLowerCase(),
      );
      if (isAgentToken || apps.length === 0) {
        return [
          {
            ...sharedFields,
            id: row.token.tokenAddress,
            appName: row.token.name || "Unknown Token",
            tokenImage: row.token.imageUrl || undefined,
            description: row.token.description || "Deployed with Minidev",
            ...(isAgentToken
              ? { href: `/agent/${row.token.tokenAddress}` }
              : {}),
          } as CardData,
        ];
      }

      // Multi-app: one card per attached app. Click goes to /app/[appId],
      // the app-focused page. Each card carries its own name, image, and
      // description while sharing the token-level stats. linkedTokenImage
      // is the backing token's own image — shown small inside the ticker
      // pill so the token's identity stays visible even though the large
      // card icon is the app's image.
      return apps.map<CardData>((app) => ({
        ...sharedFields,
        id: app.id,
        appName: app.name,
        tokenImage: app.imageUrl || row.token.imageUrl || undefined,
        linkedTokenImage: row.token.imageUrl || undefined,
        description:
          app.description || row.token.description || "Deployed with Minidev",
        href: `/app/${app.id}`,
      }));
    }),
  );
  const featuredCards: CardData[] = featuredCardsNested.flat();

  // Pin MINI's apps first (preserving their relative order), then the rest.
  const miniCards = featuredCards.filter(
    (c) => c.tokenAddress?.toLowerCase() === miniAddress.toLowerCase(),
  );
  const otherCards = featuredCards.filter(
    (c) => c.tokenAddress?.toLowerCase() !== miniAddress.toLowerCase(),
  );
  const featuredTokens = [...miniCards, ...otherCards];

  return { featuredTokens, tokensByVolume, tokensByMarketCap, tokensByRevenue };
}

export default async function Home() {
  // Platform revenue is chain-agnostic (the MINI override); compute once, share.
  const [totalPlatformRevenue, economyCounts] = await Promise.all([
    getPlatformRevenueUsd(),
    getHomeEconomyCounts(),
  ]);
  // One merged dataset across ALL chains (no per-chain toggle) — each row/card
  // shows its own chain badge.
  const data = await getHomeData(undefined, totalPlatformRevenue);
  const economyProof = buildHomeEconomyProof({
    platformRevenueUsd: totalPlatformRevenue,
    ...economyCounts,
  });

  return (
    <div className="min-h-screen w-full">
      <Navbar />
      <main className="w-full flex flex-col items-center">
        <Header />
        <BuilderCampaign />
        <EconomyProofBand metrics={economyProof} />
        <HomeChainBody data={data} />
      </main>
      <Footer />
    </div>
  );
}
