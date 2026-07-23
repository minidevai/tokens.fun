"use client";

/**
 * HomeChainBody — swaps the home body between chains without a full reload.
 *
 * Base (default) renders the server-rendered `children` (the rich, ISR-cached
 * Base home: featured + leaderboard). Robinhood renders a client-fetched grid of
 * Robinhood tokens (empty state until the first launch). This keeps the landing
 * page fast/cached for the Base majority while the toggle switches instantly.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useActiveChain } from "@/app/providers/ChainProvider";
import ChainToggle from "@/components/ChainToggle";

interface ApiToken {
  contract_address: string;
  name: string;
  symbol: string;
  img_url: string | null;
}

function RobinhoodTokens() {
  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    // Runs once on mount; initial state is already null/false, so no reset needed.
    let alive = true;
    fetch("/api/tokens?chainId=4663&limit=100")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => alive && setTokens(Array.isArray(j.data) ? j.data : []))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        Couldn&apos;t load Robinhood tokens. Please try again.
      </div>
    );
  }
  if (tokens === null) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 rounded-full border-2 border-border border-t-foreground animate-spin" />
      </div>
    );
  }
  if (tokens.length === 0) {
    return (
      <div className="text-center py-20 max-w-md mx-auto px-4">
        <h3 className="font-title font-bold text-2xl text-foreground mb-2">
          No tokens on Robinhood yet
        </h3>
        <p className="text-sm text-muted-foreground mb-6">
          Be the first to launch a coin on Robinhood Chain.
        </p>
        <Link
          href="/launch"
          className="inline-flex items-center px-6 py-3 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Launch on Robinhood
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-4 lg:px-6 py-6">
      <h2 className="font-title font-bold text-2xl text-foreground mb-4">
        Robinhood tokens
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {tokens.map((t) => (
          <Link
            key={t.contract_address}
            href={`/coin/${t.contract_address}`}
            className="rounded-3xl border border-border bg-background p-4 hover:border-border-hover transition-colors flex flex-col items-center text-center"
          >
            <div className="w-16 h-16 rounded-2xl bg-background overflow-hidden border border-border flex items-center justify-center mb-3">
              {t.img_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.img_url} alt={t.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-xl font-bold text-foreground">
                  {t.symbol?.[0] ?? "?"}
                </span>
              )}
            </div>
            <span className="font-semibold text-foreground truncate w-full">{t.name}</span>
            <span className="text-sm text-muted-foreground">${t.symbol}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function HomeChainBody({ children }: { children: React.ReactNode }) {
  const { chainId } = useActiveChain();
  const isRobinhood = chainId === 4663;

  return (
    <>
      <div className="w-full max-w-7xl mx-auto px-4 lg:px-6 pt-4 flex justify-center sm:justify-start">
        <ChainToggle />
      </div>
      {isRobinhood ? <RobinhoodTokens /> : children}
    </>
  );
}
