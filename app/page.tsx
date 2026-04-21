import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Navbar from "@/components/NavBar";
import Section from "@/components/sections/Section";
import LeaderboardClient from "./leaderboard/LeaderboardClient";
import { CardData } from "@/types/card";
import { Leaderboard } from "@/types/leaderboard";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, eq, and, or, isNull, sql } from "drizzle-orm";
import {
  getRevenueByWallet,
  getTotalPlatformRevenue,
} from "@/lib/dune-revenue";
import CountdownOverlay from "@/components/CountdownOverlay";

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
        const social = await fetchSocialProfile(
          row.token.creatorFarcasterUsername,
          row.token.creatorTwitterHandle,
        );

        const mcap = parseFloat(row.token.cachedMarketCap || "0");
        const vol = parseFloat(row.token.cachedVolume24h || "0");
        const change = parseFloat(row.token.cachedPriceChange24h || "0");
        const liveRevenue = row.token.tokenAdmin
          ? (revenueMap?.get(row.token.tokenAdmin.toLowerCase()) ?? 0)
          : 0;
        const revenue =
          liveRevenue ||
          (row.token.duneRevenueCached
            ? parseFloat(row.token.duneRevenueCached)
            : 0);

        const creatorAvatar =
          social?.farcaster?.avatarUrl ||
          social?.twitter?.avatarUrl ||
          row.user?.avatarUrl ||
          undefined;
        const displayHandle =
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
              label: "Revenue",
              value: revenue > 0 ? formatMoney(revenue) : "$0",
            },
          ],
          creatorFarcasterUsername:
            row.token.creatorFarcasterUsername || undefined,
          creatorTwitterHandle: row.token.creatorTwitterHandle || undefined,
          creatorAvatar: creatorAvatar,
          farcasterAvatarUrl: social?.farcaster?.avatarUrl || creatorAvatar,
          twitterAvatarUrl: social?.twitter?.avatarUrl || creatorAvatar,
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

// Convert CardData to Leaderboard format
function toLeaderboard(cards: CardData[]): Leaderboard[] {
  return cards.map((t: any) => ({
    id: t.id,
    name: t.appName,
    symbol: t.symbol || "???",
    image: t.tokenImage,
    creator: {
      handle: t.authorHandle || "anon",
      avatar: t.creatorAvatar || t.authorAvatar,
      address: t.tokenAdmin || t.tokenAddress || "",
    },
    priceChange: {
      h1: t.marketData?.priceChange?.h1 || 0,
      h6: t.marketData?.priceChange?.h6 || 0,
      h24: t.marketData?.priceChange?.h24 || 0,
    },
    volume: t.marketData?.volume?.h24 || 0,
    marketCap: t.marketData?.marketCap || 0,
    revenue: t.revenue ?? 0,
  }));
}

// ---------------------------------------------------------------------------
// Lean leaderboard fetch — reads from DB and fetches social avatars efficiently.
// Uses a deduplication map so if a single creator deployed 20 tokens, we only
// hit the social API once instead of 20 times.
// ---------------------------------------------------------------------------
async function getLeaderboardTokens(
  limit: number = 100,
  revenueMap?: Map<string, number>,
): Promise<Leaderboard[]> {
  try {
    const rows = await db
      .select({ token: deployedTokens, user: users })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .orderBy(
        desc(sql`COALESCE(${deployedTokens.cachedVolume24h}::numeric, 0)`),
      )
      .limit(limit);

    // Deduplicate social fetches across the 100 tokens
    const socialCache = new Map<string, Promise<any>>();
    const getSocial = (fc: string | null | undefined, tw: string | null | undefined) => {
      const key = `${fc || ""}|${tw || ""}`;
      if (key === "|") return Promise.resolve(null);
      if (!socialCache.has(key)) socialCache.set(key, fetchSocialProfile(fc, tw));
      return socialCache.get(key);
    };

    const leaderboardRows = await Promise.all(
      rows.map(async (row) => {
        const social = await getSocial(
          row.token.creatorFarcasterUsername,
          row.token.creatorTwitterHandle
        );

        const mcap    = parseFloat(row.token.cachedMarketCap     || "0");
        const vol     = parseFloat(row.token.cachedVolume24h     || "0");
        const change  = parseFloat(row.token.cachedPriceChange24h || "0");
        const liveRev = row.token.tokenAdmin
          ? (revenueMap?.get(row.token.tokenAdmin.toLowerCase()) ?? 0)
          : 0;
        const revenue = liveRev || parseFloat(row.token.duneRevenueCached || "0");

        const avatar =
          social?.farcaster?.avatarUrl ||
          social?.twitter?.avatarUrl ||
          row.user?.avatarUrl ||
          undefined;

        return {
          id:     row.token.tokenAddress,
          name:   row.token.name   || "Unknown Token",
          symbol: row.token.symbol || "TOKEN",
          image:  row.token.imageUrl || undefined,
          creator: {
            handle:  row.token.creatorFarcasterUsername ||
                     row.token.creatorTwitterHandle     || "anon",
            // The restored full avatar fallback
            avatar:  avatar,
            address: row.token.tokenAdmin || row.token.tokenAddress || "",
          },
          priceChange: { h1: 0, h6: 0, h24: change },
          volume:    vol,
          marketCap: mcap,
          revenue,
        } as Leaderboard;
      })
    );

    return leaderboardRows;
  } catch (error) {
    console.error("Error fetching leaderboard tokens:", error);
    return [];
  }
}

async function fetchSocialProfile(
  farcasterUsername?: string | null,
  twitterHandle?: string | null,
) {
  if (!farcasterUsername && !twitterHandle) return null;
  try {
    const params = new URLSearchParams();
    if (farcasterUsername) params.set("farcasterUsername", farcasterUsername);
    if (twitterHandle) params.set("twitterHandle", twitterHandle);

    const res = await fetch(
      `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/social-profile?${params.toString()}`,
      { next: { revalidate: 3600 } },
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Social fetch error:", error);
    return null;
  }
}

export default async function Home() {
  const miniAddress = "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";

  // Fetch revenue map + total platform revenue + leaderboard rows concurrently.
  // getLeaderboardTokens() reads only from DB — no external social API calls.
  let revenueMap: Map<string, number> | undefined;
  try {
    revenueMap = await getRevenueByWallet();
  } catch (err) {
    console.error("[Home] Failed to fetch Dune revenue map:", err);
  }

  // Run leaderboard fetch + platform revenue in parallel — both are DB/cache only
  const [leaderboardRows, totalPlatformRevenue] = await Promise.all([
    getLeaderboardTokens(100, revenueMap),
    getTotalPlatformRevenue(),
  ]);

  // Apply MINI revenue override on the leaderboard rows
  const baseLeaderboard = leaderboardRows.map((token) =>
    token.id.toLowerCase() === miniAddress.toLowerCase() && totalPlatformRevenue > 0
      ? { ...token, revenue: totalPlatformRevenue }
      : token,
  );

  const initialData = {
    "tx-h24":      [...baseLeaderboard].sort((a, b) => b.volume    - a.volume),
    "market-cap":  [...baseLeaderboard].sort((a, b) => b.marketCap - a.marketCap),
    "deployed-at": [...baseLeaderboard].sort((a, b) => b.revenue   - a.revenue),
  };

  // ----- Featured section (social fetches only for these ~8 tokens) ----------
  // Fetch featured rows from DB, then enrich with social profiles.
  // This is intentionally separate and can afford the extra latency since
  // featured is a curated small set.
  const featuredRows = await db
    .select({ token: deployedTokens, user: users })
    .from(deployedTokens)
    .leftJoin(users, eq(deployedTokens.userId, users.id))
    .where(eq(deployedTokens.isFeatured, true));

  // Enrich featured tokens with social profiles in parallel
  const featuredCards: CardData[] = await Promise.all(
    featuredRows.map(async (row) => {
      const social = await fetchSocialProfile(
        row.token.creatorFarcasterUsername,
        row.token.creatorTwitterHandle,
      );
      const mcap   = parseFloat(row.token.cachedMarketCap      || "0");
      const vol    = parseFloat(row.token.cachedVolume24h      || "0");
      const change = parseFloat(row.token.cachedPriceChange24h || "0");
      const liveRevenue = row.token.tokenAdmin
        ? (revenueMap?.get(row.token.tokenAdmin.toLowerCase()) ?? 0)
        : 0;
      const revenue =
        liveRevenue || parseFloat(row.token.duneRevenueCached || "0");
      const creatorAvatar =
        social?.farcaster?.avatarUrl ||
        social?.twitter?.avatarUrl   ||
        row.user?.avatarUrl           ||
        undefined;
      const displayHandle =
        row.token.creatorFarcasterUsername ||
        row.token.creatorTwitterHandle     || "";

      let card: CardData = {
        id:           row.token.tokenAddress,
        position:     0,
        appName:      row.token.name   || "Unknown Token",
        symbol:       row.token.symbol || "TOKEN",
        tokenAddress: row.token.tokenAddress,
        poolAddress:  row.token.poolId || undefined,
        authorHandle: displayHandle,
        authorAvatar: creatorAvatar,
        tokenImage:   row.token.imageUrl || undefined,
        description:  row.token.description || "Deployed with Minidev",
        stats: [
          { id: "mktcap",  label: "Market Cap",  value: formatMoney(mcap) },
          { id: "24h",     label: "Volume",       value: formatMoney(vol) },
          { id: "24h△",    label: "24h Change",  value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%` },
          { id: "revenue", label: "Revenue",      value: revenue > 0 ? formatMoney(revenue) : "$0" },
        ],
        creatorFarcasterUsername: row.token.creatorFarcasterUsername || undefined,
        creatorTwitterHandle:     row.token.creatorTwitterHandle     || undefined,
        creatorAvatar,
        farcasterAvatarUrl: social?.farcaster?.avatarUrl || creatorAvatar,
        twitterAvatarUrl:   social?.twitter?.avatarUrl   || creatorAvatar,
      };

      // Override MINI revenue with total platform revenue
      if (
        row.token.tokenAddress.toLowerCase() === miniAddress.toLowerCase() &&
        totalPlatformRevenue > 0
      ) {
        card = {
          ...card,
          stats: card.stats?.map((s) =>
            s.id === "revenue"
              ? { ...s, value: formatMoney(totalPlatformRevenue) }
              : s,
          ),
        };
      }

      return card;
    }),
  );

  // Pin MINI first, then the rest of featured
  const miniToken = featuredCards.find(
    (t) => t.id?.toLowerCase() === miniAddress.toLowerCase(),
  );
  const featuredTokens = miniToken
    ? [miniToken, ...featuredCards.filter((t) => t.id?.toLowerCase() !== miniAddress.toLowerCase())]
    : featuredCards;


  return (
    <div className="min-h-screen w-full">
      <Navbar />
      <main className="w-full flex flex-col items-center">
        <Header />
        <Section
          title={"Featured"}
          apps={featuredTokens.slice(0, 8)}
          showVerifiedTick={true}
        />

        {/* <Section
          title={"Recent"}
          apps={allTokens}
          showVerifiedTick={false}
        /> */}
        <div className="w-full max-w-7xl px-4 lg:px-6 mb-20 mx-auto">
          <CountdownOverlay>
            <LeaderboardClient initialData={initialData} />
          </CountdownOverlay>
        </div>
      </main>
      <Footer />
    </div>
  );
}
