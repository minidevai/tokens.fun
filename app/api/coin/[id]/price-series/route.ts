import { NextRequest, NextResponse } from "next/server";
import { getTokenWithUserByAddress } from "@/lib/server/token-read-model";
import { getNumeraire } from "@/lib/launch/numeraires";
import { createOnChainPoolPriceReader } from "@/lib/launch/numerairePrice";
import { getEthPriceUsd } from "@/lib/launch/ethPriceUsd";
import { coinUsdSeriesViaNumeraire } from "@/lib/launch/numeraireCoinSeries";

/**
 * GET /api/coin/[id]/price-series
 *
 * A native USD price series for a coin paired against a display:"twap-usd"
 * numeraire (Base tokenized stocks). GeckoTerminal/DexScreener do not index a
 * stock-quoted pool, so the coin page has no chart to embed; this derives one
 * on-chain from the coin's own pool, reusing the exact valuation the market-data
 * cron already uses (numerairePerCoin × numeraire-USD), sampled across blocks.
 *
 * Only serves stock-paired coins — a WETH-paired coin has GeckoTerminal and does
 * not need this. Public data (on-chain), so no auth; cached briefly.
 */
type RouteContext = { params: Promise<{ id: string }> };

// Base ~2s/block. Used only to timestamp points for the axis — the chart is a
// display aid, so approximate block time is fine (points are still ordered and
// spaced correctly relative to each other).
const BASE_BLOCK_SECONDS = 2;

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Token id required" }, { status: 400 });
  }

  const row = await getTokenWithUserByAddress(id);
  if (!row) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }
  const { token } = row;
  const chainId = token.chainId ?? 8453;

  const numeraire = token.pairedToken ? getNumeraire(chainId, token.pairedToken) : null;
  // This endpoint exists only for the stock-paired case. A WETH-paired coin (no
  // numeraire, or display:"dex") should use GeckoTerminal — say so explicitly so
  // the client falls back rather than rendering an empty native chart.
  if (!numeraire || numeraire.display !== "twap-usd") {
    return NextResponse.json({ error: "not a stock-paired coin", useGecko: true }, { status: 409 });
  }
  if (!token.poolId) {
    return NextResponse.json({ error: "No pool for this token" }, { status: 404 });
  }

  const ethPriceUsd = await getEthPriceUsd().catch(() => 0);
  if (!(ethPriceUsd > 0)) {
    return NextResponse.json({ error: "ETH price unavailable" }, { status: 503 });
  }

  const reader = createOnChainPoolPriceReader(chainId);
  const series = await coinUsdSeriesViaNumeraire({
    coinAddress: token.tokenAddress,
    coinDecimals: token.decimals ?? 18,
    numeraire,
    coinPoolId: token.poolId as `0x${string}`,
    reader,
    ethPriceUsd,
  });

  if (!series) {
    // Not an error — a coin younger than the window (or a transient RPC dip) just
    // has too few points yet. The client shows "not enough data" and retries.
    return NextResponse.json({ points: [], symbol: token.symbol ?? null }, {
      headers: { "Cache-Control": "public, max-age=30" },
    });
  }

  // Approximate wall-clock time per point from block spacing anchored to now
  // (the newest sampled block is ~now). Millisecond timestamps for the client.
  const nowMs = Date.now();
  const points = series.points.map((p) => ({
    t: nowMs - Number(series.latestBlock - p.blockNumber) * BASE_BLOCK_SECONDS * 1000,
    price: p.priceUsd,
  }));

  return NextResponse.json(
    {
      points,
      symbol: token.symbol ?? null,
      numeraireSymbol: numeraire.symbol,
      usdPerNumeraire: series.usdPerNumeraire,
    },
    {
      // Archival sampling is comparatively expensive; short cache keeps an active
      // coin page from re-reading dozens of blocks on every mount.
      headers: { "Cache-Control": "public, max-age=120" },
    },
  );
}
