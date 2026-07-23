"use client";

/**
 * HomeChainBody — renders the active chain's home sections (Featured + Leaderboard)
 * using the SAME components as before, just fed the active chain's data. Both chains'
 * payloads are computed server-side and passed in, so the toggle (now in the Navbar)
 * swaps between identical UIs instantly, with no refetch, and the page stays ISR-cached.
 */
import Link from "next/link";
import { useActiveChain } from "@/app/providers/ChainProvider";
import Section from "@/components/home/Section";
import LeaderboardClient from "@/components/home/LeaderboardClient";
import CountdownOverlay from "@/components/home/CountdownOverlay";
import type { CardData } from "@/types/card";
import type { Leaderboard } from "@/types/leaderboard";

export interface HomeData {
  featuredTokens: CardData[];
  tokensByVolume: Leaderboard[];
  tokensByMarketCap: Leaderboard[];
  tokensByRevenue: Leaderboard[];
}

export default function HomeChainBody({
  base,
  robinhood,
}: {
  base: HomeData;
  robinhood: HomeData;
}) {
  const { chainId, chain, hydrated } = useActiveChain();

  // Until the persisted chain is read (client-side), show a brief loading state
  // instead of flashing the default-chain (Base) content and then swapping.
  if (!hydrated) {
    return (
      <div className="flex w-full justify-center py-32">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-foreground" />
      </div>
    );
  }

  const data = chainId === 4663 ? robinhood : base;
  const isEmpty =
    data.featuredTokens.length === 0 && data.tokensByVolume.length === 0;

  if (isEmpty) {
    return (
      <div className="text-center py-24 max-w-md mx-auto px-4">
        <h3 className="font-title font-bold text-2xl text-foreground mb-2">
          No tokens on {chain.label} yet
        </h3>
        <p className="text-sm text-muted-foreground mb-6">
          Be the first to launch a coin on {chain.label}.
        </p>
        <Link
          href="/launch"
          className="inline-flex items-center px-6 py-3 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Launch on {chain.label}
        </Link>
      </div>
    );
  }

  return (
    <>
      <Section
        title={"Featured"}
        apps={data.featuredTokens.slice(0, 8)}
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
