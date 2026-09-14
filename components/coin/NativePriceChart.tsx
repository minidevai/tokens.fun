"use client";

/**
 * A native USD price chart for stock-paired coins (Base tokenized-stock
 * numeraires), used where GeckoTerminal/DexScreener have no pool to embed. Data
 * comes from /api/coin/[id]/price-series, which derives the series on-chain from
 * the coin's own pool (numerairePerCoin × numeraire-USD) sampled across blocks.
 *
 * Deliberately dependency-free: a hand-rolled SVG line + area, so it inherits the
 * page theme and adds no chart library. It is a lightweight overview, not a
 * trading terminal — no crosshair/zoom, matching the "mini-chart" intent.
 */
import { useEffect, useMemo, useState } from "react";

interface Point {
  t: number;
  price: number;
}
interface SeriesResponse {
  points: Point[];
  symbol?: string | null;
  numeraireSymbol?: string | null;
  usdPerNumeraire?: number;
}

interface NativePriceChartProps {
  contractAddress: string;
  symbol?: string | null;
}

const containerClass =
  "w-full h-full lg:h-[70vh] py-1.5 flex flex-col rounded-[2.25rem] border border-border bg-background overflow-hidden";

function formatUsd(v: number): string {
  if (v <= 0) return "$0";
  if (v < 0.00001) return `$${v.toExponential(2)}`;
  if (v < 1) return `$${v.toPrecision(3)}`;
  return `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export default function NativePriceChart({ contractAddress, symbol }: NativePriceChartProps) {
  const [data, setData] = useState<SeriesResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");

  useEffect(() => {
    // `state` starts at "loading", so no synchronous reset is needed here; the
    // component is mounted per coin page (contractAddress is stable for its life).
    let cancelled = false;
    fetch(`/api/coin/${contractAddress}/price-series`)
      .then(async (r) => {
        // 409 = WETH-paired coin (shouldn't reach here); treat as empty.
        if (!r.ok) return { points: [] } as SeriesResponse;
        return (await r.json()) as SeriesResponse;
      })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setState(d.points && d.points.length >= 2 ? "ready" : "empty");
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
  }, [contractAddress]);

  const geom = useMemo(() => {
    const pts = data?.points ?? [];
    if (pts.length < 2) return null;
    const W = 1000;
    const H = 380;
    const padX = 8;
    const padY = 24;
    const prices = pts.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || max || 1;
    const t0 = pts[0].t;
    const tSpan = pts[pts.length - 1].t - t0 || 1;
    const x = (t: number) => padX + ((t - t0) / tSpan) * (W - padX * 2);
    const y = (p: number) => padY + (1 - (p - min) / range) * (H - padY * 2);
    const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)},${y(p.price).toFixed(1)}`).join(" ");
    const area = `${line} L${x(pts[pts.length - 1].t).toFixed(1)},${H - padY} L${x(t0).toFixed(1)},${H - padY} Z`;
    return { W, H, line, area, min, max, last: prices[prices.length - 1], first: prices[0] };
  }, [data]);

  const changePct = geom ? ((geom.last - geom.first) / geom.first) * 100 : 0;
  const up = changePct >= 0;

  return (
    <div className={containerClass}>
      <div className="flex-1 p-4 flex flex-col min-h-0">
        {/* Header */}
        <div className="flex items-baseline justify-between gap-3 px-1 mb-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm font-semibold text-foreground truncate">
              {symbol || data?.symbol || "Token"} price
            </span>
            <span className="text-xs text-muted-foreground">USD</span>
          </div>
          {state === "ready" && geom ? (
            <div className="flex items-baseline gap-2 flex-shrink-0">
              <span className="text-base font-bold text-foreground tabular-nums">
                {formatUsd(geom.last)}
              </span>
              <span
                className={`text-xs font-semibold tabular-nums ${up ? "text-green-500" : "text-red-500"}`}
              >
                {up ? "▲" : "▼"} {Math.abs(changePct).toFixed(2)}%
              </span>
            </div>
          ) : null}
        </div>

        {/* Chart body */}
        <div className="flex-1 min-h-[240px] relative">
          {state === "loading" ? (
            <div className="absolute inset-0 flex items-center justify-center text-muted-foreground text-sm">
              Loading price…
            </div>
          ) : state === "ready" && geom ? (
            <svg
              viewBox={`0 0 ${geom.W} ${geom.H}`}
              preserveAspectRatio="none"
              className="w-full h-full"
              role="img"
              aria-label={`${symbol || "token"} USD price chart`}
            >
              <defs>
                <linearGradient id="npc-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={up ? "#22c55e" : "#ef4444"} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={up ? "#22c55e" : "#ef4444"} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={geom.area} fill="url(#npc-fill)" />
              <path
                d={geom.line}
                fill="none"
                stroke={up ? "#22c55e" : "#ef4444"}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-muted-foreground text-sm gap-1 px-6">
              <span className="font-medium text-foreground">Not enough trade history yet</span>
              <span className="text-xs">
                This coin is paired against {data?.numeraireSymbol || "a tokenized stock"}, which
                external chart providers don&apos;t index. The chart fills in as it trades.
              </span>
            </div>
          )}
        </div>

        {/* Footnote: be honest about how the price is derived. */}
        {state === "ready" && data?.numeraireSymbol ? (
          <p className="px-1 pt-2 text-[11px] leading-tight text-muted-foreground">
            Derived on-chain from the {symbol || data.symbol}/{data.numeraireSymbol} pool ×
            current {data.numeraireSymbol}/USD. GeckoTerminal doesn&apos;t index stock-paired
            pools, so this is a native estimate.
          </p>
        ) : null}
      </div>
    </div>
  );
}
