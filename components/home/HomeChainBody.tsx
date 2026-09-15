/**
 * HomeChainBody — renders the home sections (Trending + Leaderboard) for ALL chains
 * in one merged list. The per-chain toggle was removed; each row/card carries its own
 * chain badge instead, so Base and Robinhood tokens live on the same page.
 */
import Link from "next/link";
import Section from "@/components/home/Section";
import LeaderboardClient from "@/components/home/LeaderboardClient";
import CountdownOverlay from "@/components/home/CountdownOverlay";
import type { CardData } from "@/types/card";
import type { Leaderboard } from "@/types/leaderboard";

export interface HomeData {
  trendingTokens: CardData[];
  tokensByVolume: Leaderboard[];
  tokensByMarketCap: Leaderboard[];
  tokensByRevenue: Leaderboard[];
}

export default function HomeChainBody({ data }: { data: HomeData }) {
  const isEmpty =
    data.trendingTokens.length === 0 && data.tokensByVolume.length === 0;

  if (isEmpty) {
    return (
      <div className="text-center py-24 max-w-md mx-auto px-4">
        <h3 className="font-title font-bold text-2xl text-foreground mb-2">
          No tokens yet
        </h3>
        <p className="text-sm text-muted-foreground mb-6">
          Be the first to launch a coin.
        </p>
        <Link
          href="/launch"
          className="inline-flex items-center px-6 py-3 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Launch a coin
        </Link>
      </div>
    );
  }

  return (
    <>
      <Section
        title={"Trending"}
        apps={data.trendingTokens.slice(0, 3)}
        showVerifiedTick={true}
      />
      <div className="w-full max-w-7xl px-4 lg:px-6 mb-20 mx-auto">
        <CountdownOverlay>
          <LeaderboardClient
            tokensByVolume={data.tokensByVolume}
            tokensByMarketCap={data.tokensByMarketCap}
            tokensByRevenue={data.tokensByRevenue}
          />
        </CountdownOverlay>
      </div>
    </>
  );
}
