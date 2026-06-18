"use client";

import { useEffect, useState } from "react";
import { FiArrowUpRight } from "react-icons/fi";

interface Burn {
  txHash?: string;
  amountUsd?: number | string | null;
  tokenAmount?: number | string | null;
  burnedAt?: string | null;
  timestamp?: string | null;
}

interface BuybackData {
  configured: boolean;
  live?: boolean;
  buybackPercent?: number | null;
  buybackWalletAddress?: string | null;
  // earnkit token-buyback-status payload (best-effort, shape-tolerant)
  recentBurns?: Burn[];
  burns?: Burn[];
  executions?: Burn[];
  balanceUsd?: number | string | null;
  totalBurnedUsd?: number | string | null;
}

const money = (n: unknown) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "$0";
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}m`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}k`;
  return `$${v.toFixed(2)}`;
};

const short = (a?: string | null) =>
  a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";

export default function BuybacksHistory({
  contractAddress,
}: {
  contractAddress: string;
}) {
  const [data, setData] = useState<BuybackData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch(`/api/coin/${contractAddress}/buyback-history`)
      .then((r) => r.json())
      .then((d) => alive && setData(d))
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [contractAddress]);

  const wrap = (children: React.ReactNode) => (
    <div className="rounded-[2.25rem] h-[70vh] border border-border bg-background overflow-y-auto scrollbar-hide p-6 md:p-8">
      {children}
    </div>
  );

  if (loading) {
    return wrap(
      <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
        Loading buybacks…
      </div>,
    );
  }

  if (!data?.configured) {
    return wrap(
      <div className="h-full flex items-center justify-center text-center text-muted-foreground text-sm max-w-xs mx-auto">
        No buyback configured for this agent.
      </div>,
    );
  }

  const burns = data.recentBurns ?? data.burns ?? data.executions ?? [];
  const wallet = data.buybackWalletAddress;

  return wrap(
    <div className="flex flex-col gap-6">
      {/* Headline */}
      <div>
        <h3 className="text-xl font-bold text-foreground">Buybacks</h3>
        <p className="text-sm text-muted-foreground mt-1">
          <span className="font-semibold text-primary">
            {data.buybackPercent}%
          </span>{" "}
          of this agent&apos;s revenue automatically buys back and burns the
          token — onchain and verifiable.
        </p>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-secondary/40 p-4">
          <p className="text-xs text-muted-foreground">Accumulated</p>
          <p className="text-lg font-bold text-foreground mt-1">
            {money(data.balanceUsd)}
          </p>
        </div>
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <p className="text-xs text-muted-foreground">Total burned</p>
          <p className="text-lg font-bold text-primary mt-1">
            {money(data.totalBurnedUsd)}
          </p>
        </div>
      </div>

      {/* Buyback wallet */}
      {wallet && (
        <a
          href={`https://basescan.org/address/${wallet}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between rounded-2xl border border-border bg-background p-4 hover:border-border-hover transition-colors"
        >
          <div>
            <p className="text-xs text-muted-foreground">Buyback wallet</p>
            <p className="text-sm font-mono text-foreground mt-0.5">
              {short(wallet)}
            </p>
          </div>
          <span className="text-xs font-semibold text-primary inline-flex items-center gap-1">
            Basescan <FiArrowUpRight />
          </span>
        </a>
      )}

      {/* History */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-subtle-foreground mb-3">
          Burn history
        </p>
        {burns.length > 0 ? (
          <ul className="space-y-2">
            {burns.map((b, i) => (
              <li
                key={b.txHash ?? i}
                className="flex items-center justify-between rounded-xl border border-border bg-secondary/30 px-4 py-3"
              >
                <span className="text-sm font-semibold text-foreground">
                  {money(b.amountUsd)} burned
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground">
                    {(b.burnedAt || b.timestamp || "").slice(0, 10)}
                  </span>
                  {b.txHash && (
                    <a
                      href={`https://basescan.org/tx/${b.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary inline-flex items-center gap-0.5"
                    >
                      tx <FiArrowUpRight />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No burns yet — they appear here as revenue accumulates and the
            buyback executes
            {wallet ? ". Inspect the wallet on Basescan above." : "."}
          </p>
        )}
      </div>
    </div>,
  );
}
