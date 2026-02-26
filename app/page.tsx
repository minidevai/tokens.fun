import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Navbar from "@/components/NavBar";
import Section from "@/components/sections/Section";
import LeaderboardClient from "./leaderboard/LeaderboardClient";
import { getLeaderboardData } from "./lib/api";
import { CardData } from "@/types/card";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, eq, and, or, isNull } from "drizzle-orm";
import WarningMsg from "@/components/WarningMsg";

// Force dynamic rendering - no caching
export const dynamic = "force-dynamic";
export const revalidate = 0;

// Helper to format money
const formatMoney = (n: number) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
  if (n > 0) return `$${n.toFixed(2)}`;
  return "$0";
};

// Fetch market data from DexScreener (same source as leaderboard)
async function getMarketDataForToken(tokenAddress: string) {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const res = await fetch(
      `${baseUrl}/api/market-data?tokenAddress=${tokenAddress}&live=true`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error(`[Home] Market data fetch error for ${tokenAddress}:`, error);
    return null;
  }
}

// Fetch social profile data (avatar, display name) from Farcaster or Twitter
async function getSocialProfile(
  farcasterUsername?: string | null,
  twitterHandle?: string | null,
) {
  if (!farcasterUsername && !twitterHandle) return null;

  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const params = new URLSearchParams();
    if (farcasterUsername) params.set("farcasterUsername", farcasterUsername);
    if (twitterHandle) params.set("twitterHandle", twitterHandle);

    const res = await fetch(
      `${baseUrl}/api/social-profile?${params.toString()}`,
      { next: { revalidate: 3600 } }, // Cache for 1 hour
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Social profile fetch error:", error);
    return null;
  }
}

// Fetch tokens deployed by us from our database
async function getOurTokens(
  limit: number = 20,
  isAgentToken?: boolean,
): Promise<CardData[]> {
  try {
    // Build where conditions
    let whereClause = undefined;
    if (isAgentToken !== undefined) {
      if (isAgentToken) {
        // Agent tokens: isAgentToken = true
        whereClause = eq(deployedTokens.isAgentToken, true);
      } else {
        // App tokens: isAgentToken = false OR isAgentToken IS NULL (treat NULL as app token)
        whereClause = or(
          eq(deployedTokens.isAgentToken, false),
          isNull(deployedTokens.isAgentToken),
        );
      }
    }

    // Fetch directly from database instead of API route
    const tokens = await db
      .select({
        token: deployedTokens,
        user: users,
      })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(whereClause)
      .orderBy(desc(deployedTokens.createdAt))
      .limit(limit);

    // Fetch market data and social profiles for each token
    const tokensWithMarketData = await Promise.all(
      tokens.map(async (row) => {
        // Fetch market data and social profile in parallel
        const [market, socialProfile] = await Promise.all([
          getMarketDataForToken(row.token.tokenAddress),
          // Fetch social profile if we have a Farcaster or Twitter username
          row.token.creatorFarcasterUsername || row.token.creatorTwitterHandle
            ? getSocialProfile(
                row.token.creatorFarcasterUsername,
                row.token.creatorTwitterHandle,
              )
            : Promise.resolve(null),
        ]);

        const mcap = market?.marketCap ?? 0;
        const vol = market?.volume?.h24 ?? 0;
        const change = market?.priceChange?.h24 ?? 0;

        // Get avatars from social profile (Farcaster priority for primary)
        const creatorAvatar =
          socialProfile?.avatarUrl || row.user?.avatarUrl || undefined;
        const farcasterAvatarUrl =
          socialProfile?.farcaster?.avatarUrl || undefined;
        const twitterAvatarUrl = socialProfile?.twitter?.avatarUrl || undefined;

        // Display handle: prefer Farcaster, then Twitter (no address fallback for cards)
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
            { id: "mktcap", label: "MCAP", value: formatMoney(mcap) },
            { id: "24h", label: "24h Vol", value: formatMoney(vol) },
            {
              id: "24h△",
              label: "24h△",
              value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%`,
            },
            { id: "revenue", label: "Revenue", value: formatMoney(mcap) }, // need to change with revenue data
          ],
          // Creator social fields
          creatorFarcasterUsername:
            row.token.creatorFarcasterUsername || undefined,
          creatorTwitterHandle: row.token.creatorTwitterHandle || undefined,
          creatorAvatar: creatorAvatar,
          farcasterAvatarUrl,
          twitterAvatarUrl,
        } as CardData;
      }),
    );

    return tokensWithMarketData;
  } catch (error) {
    console.error("Error fetching our tokens:", error);
    return [];
  }
}

export default async function Home() {
  // Fetch app tokens, agent tokens, and leaderboard data in parallel
  const [
    appTokens,
    agentTokens,
    agentLeaderboard,
    appLeaderboard,
    allLeaderboard,
  ] = await Promise.all([
    getOurTokens(8, false), // App coins (isAgentToken = false)
    getOurTokens(8, true), // Agent coins (isAgentToken = true)
    getLeaderboardData("tx-h24-agents"), // Agent tokens for "Top agents 24h"
    getLeaderboardData("tx-h24"), // App tokens for "Top apps 24h"
    getLeaderboardData("deployed-at"), // All tokens for other tabs
  ]);

  // Separate leaderboard data for each tab
  const initialData = {
    "tx-h24-agents": agentLeaderboard,
    "tx-h24": appLeaderboard,
    "market-cap": allLeaderboard,
    "deployed-at": allLeaderboard,
  };

  return (
    <div className="min-h-screen w-full">
      <Navbar />
      <WarningMsg />
      <main className="w-full flex flex-col items-center">
        <Header />

        <Section
          title={"Featured"}
          apps={agentTokens}
          showVerifiedTick={true}
        />
        {/*<Section title={"AppCoins"} apps={appTokens} showVerifiedTick={true} />*/}
        <div className="w-full max-w-7xl px-4 lg:px-6 mb-20 mx-auto">
          <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
            <div className="p-4 sm:p-8">
              <LeaderboardClient initialData={initialData} />
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
