import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Navbar from "@/components/NavBar";
import Section from "@/components/sections/Section";
import LeaderboardClient from "./leaderboard/LeaderboardClient";
import { CardData } from "@/types/card";
import { Leaderboard } from "@/types/leaderboard";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, eq, and, or, isNull } from "drizzle-orm";
import {
  getRevenueByWallet,
  getTotalPlatformRevenue,
} from "@/lib/dune-revenue";
import CountdownOverlay from "@/components/CountdownOverlay";

// Force dynamic rendering - no caching
export const dynamic = "force-dynamic";
export const revalidate = 0;

// Helper to format money
const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

// Fetch market data directly from DexScreener (no self-fetch)
async function getMarketDataForToken(tokenAddress: string) {
  try {
    const res = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${tokenAddress}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      pairs?: {
        chainId: string;
        marketCap?: number;
        fdv?: number;
        volume?: { h1?: number; h6?: number; h24?: number };
        priceChange?: { h1?: number; h6?: number; h24?: number };
        liquidity?: { usd?: number };
        priceUsd?: string;
        pairAddress?: string;
        url?: string;
      }[];
    };

    // Find best Base pair by liquidity
    const basePairs = data.pairs?.filter((p) => p.chainId === "base") || [];
    const best = basePairs.sort(
      (a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0),
    )[0];

    if (!best) return null;

    return {
      found: true,
      marketCap: best.marketCap || 0,
      fdv: best.fdv || 0,
      priceUsd: best.priceUsd || "0",
      volume: {
        h1: best.volume?.h1 || 0,
        h6: best.volume?.h6 || 0,
        h24: best.volume?.h24 || 0,
      },
      priceChange: {
        h1: best.priceChange?.h1 || 0,
        h6: best.priceChange?.h6 || 0,
        h24: best.priceChange?.h24 || 0,
      },
    };
  } catch (error) {
    console.error(`[Home] DexScreener error for ${tokenAddress}:`, error);
    return null;
  }
}

// Fetch tokens deployed by us from our database
async function getOurTokens(
  limit: number = 20,
  isAgentToken?: boolean,
  revenueMap?: Map<string, number>,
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

    const tokens = await db
      .select({ token: deployedTokens, user: users })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(whereClause)
      .orderBy(desc(deployedTokens.createdAt))
      .limit(limit);

    const tokensWithMarketData = await Promise.all(
      tokens.map(async (row) => {
        // Fetch Market Data and Social Profile in parallel
        const [market, social] = await Promise.all([
          getMarketDataForToken(row.token.tokenAddress),
          fetchSocialProfile(
            row.token.creatorFarcasterUsername,
            row.token.creatorTwitterHandle,
          ),
        ]);

        const mcap = market?.marketCap ?? 0;
        const vol = market?.volume?.h24 ?? 0;
        const change = market?.priceChange?.h24 ?? 0;
        const liveRevenue = row.token.tokenAdmin
          ? (revenueMap?.get(row.token.tokenAdmin.toLowerCase()) ?? 0)
          : 0;
        const revenue =
          liveRevenue ||
          (row.token.duneRevenueCached
            ? parseFloat(row.token.duneRevenueCached)
            : 0);

        // Fetch creator avatar from social profile
        let creatorAvatar = row.user?.avatarUrl || undefined;
        const farcasterUsername = row.token.creatorFarcasterUsername;
        const twitterHandle = row.token.creatorTwitterHandle;

        if (!creatorAvatar && (farcasterUsername || twitterHandle)) {
          try {
            const params = new URLSearchParams();
            if (farcasterUsername)
              params.set("farcasterUsername", farcasterUsername);
            if (twitterHandle) params.set("twitterHandle", twitterHandle);
            const profileRes = await fetch(
              `${process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"}/api/social-profile?${params.toString()}`,
              { next: { revalidate: 3600 } },
            );
            if (profileRes.ok) {
              const profileJson = await profileRes.json();
              if (profileJson.success) {
                creatorAvatar = profileJson.data?.avatarUrl || undefined;
              }
            }
          } catch {
            // Non-critical: skip avatar
          }
        }

        // Display handle: prefer Farcaster, then Twitter
        const displayHandle = farcasterUsername || twitterHandle || "";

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
            // Updated labels to match Card.tsx requirements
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
          marketData: market,
          tokenAdmin: row.token.tokenAdmin,
          revenue: revenue,
        } as CardData;
      }),
    );

    return tokensWithMarketData;
  } catch (error) {
    console.error("Error fetching our tokens:", error);
    return [];
  }
}

// Convert CardData to Leaderboard format
function toLeaderboard(
  cards: CardData[],
  revenueMap?: Map<string, number>,
): Leaderboard[] {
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
    // ✅ Add revenue so leaderboard can sort by it
    revenue: t.tokenAdmin
      ? (revenueMap?.get(t.tokenAdmin.toLowerCase()) ?? 0)
      : 0,
  }));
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
  // Fetch revenue map first (needed by getOurTokens for per-token revenue)
  let revenueMap: Map<string, number> | undefined;
  try {
    revenueMap = await getRevenueByWallet();
  } catch (err) {
    console.error("[Home] Failed to fetch Dune revenue map:", err);
  }

  // Fetch tokens (DexScreener) + total platform revenue concurrently
  // getTotalPlatformRevenue is only needed for the MINI override, so it
  // must not block the market-data fetches (avoids Vercel timeout issues).
  const [appTokens, agentTokens, allTokens, totalPlatformRevenue] =
    await Promise.all([
      getOurTokens(20, false, revenueMap), // App coins (isAgentToken = false)
      getOurTokens(20, true, revenueMap), // Agent coins (isAgentToken = true)
      getOurTokens(20, undefined, revenueMap), // All tokens (no filter)
      getTotalPlatformRevenue(),
    ]);

  // Pin MINI token first in Featured, followed by agent tokens
  const miniAddress = "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";
  let miniToken = allTokens.find(
    (t) => t.id?.toLowerCase() === miniAddress.toLowerCase(),
  );

  // Override MINI revenue with total platform revenue from Dune query 6834571 (revenue_usd column)
  if (miniToken && totalPlatformRevenue > 0) {
    miniToken = {
      ...miniToken,
      stats: miniToken.stats?.map((s) =>
        s.id === "revenue"
          ? { ...s, value: formatMoney(totalPlatformRevenue) }
          : s,
      ),
    };
  }

  // MINI may not be in the top 20 recent — fetch it directly if missing
  if (!miniToken) {
    const [miniRow] = await db
      .select({ token: deployedTokens, user: users })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(eq(deployedTokens.tokenAddress, miniAddress))
      .limit(1);

    if (miniRow) {
      const [market, social] = await Promise.all([
        getMarketDataForToken(miniRow.token.tokenAddress),
        fetchSocialProfile(
          miniRow.token.creatorFarcasterUsername,
          miniRow.token.creatorTwitterHandle,
        ),
      ]);
      const mcap = market?.marketCap ?? 0;
      const vol = market?.volume?.h24 ?? 0;
      const change = market?.priceChange?.h24 ?? 0;
      const revenue =
        totalPlatformRevenue ||
        (miniRow.token.duneRevenueCached
          ? parseFloat(miniRow.token.duneRevenueCached)
          : 0);

      const displayHandle =
        miniRow.token.creatorFarcasterUsername ||
        miniRow.token.creatorTwitterHandle ||
        "";
      const creatorAvatar =
        social?.farcaster?.avatarUrl ||
        social?.twitter?.avatarUrl ||
        miniRow.user?.avatarUrl ||
        undefined;

      miniToken = {
        id: miniRow.token.tokenAddress,
        position: 0,
        appName: miniRow.token.name || "minidev",
        symbol: miniRow.token.symbol || "MINI",
        tokenAddress: miniRow.token.tokenAddress,
        poolAddress: miniRow.token.poolId || undefined,
        authorHandle: displayHandle,
        authorAvatar: creatorAvatar,
        tokenImage: miniRow.token.imageUrl || undefined,
        description: miniRow.token.description || "Deployed with Minidev",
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
          miniRow.token.creatorFarcasterUsername || undefined,
        creatorTwitterHandle: miniRow.token.creatorTwitterHandle || undefined,
        creatorAvatar,
        farcasterAvatarUrl: social?.farcaster?.avatarUrl || creatorAvatar,
        twitterAvatarUrl: social?.twitter?.avatarUrl || creatorAvatar,
      };
    }
  }

  const featuredTokens = miniToken
    ? [
        miniToken,
        ...agentTokens.filter(
          (t) => t.id?.toLowerCase() !== miniAddress.toLowerCase(),
        ),
      ]
    : agentTokens;

  const baseLeaderboard = toLeaderboard(allTokens, revenueMap);

  const initialData = {
    "tx-h24": [...baseLeaderboard].sort((a, b) => b.volume - a.volume),
    "market-cap": [...baseLeaderboard].sort(
      (a, b) => b.marketCap - a.marketCap,
    ),
    revenue: [...baseLeaderboard].sort((a, b) => b.revenue - a.revenue),
  };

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
