/**
 * A historical USD price series for a coin paired against a non-WETH numeraire.
 *
 * DexScreener/GeckoTerminal do not index a pool quoted in a tokenized stock, so a
 * stock-paired coin renders a blank chart. `numeraireCoinUsd.ts` already values
 * one such coin at a single (latest) block; this samples the SAME derivation
 * across a window of past blocks so the coin page can draw a native line chart:
 *
 *     coinUsd(block) = (numeraire per coin at `block`, from the coin's own pool)
 *                        × (USD per numeraire, current)
 *
 * The numeraire→USD leg is priced ONCE (current) and held flat across the window.
 * That is deliberate for an MVP: the dominant early signal is the coin↔numeraire
 * ratio (a fresh coin is far more volatile than the stock it is paired to), and
 * pricing the numeraire per block would double the archival reads. The chart is
 * therefore "pool ratio × today's numeraire price", which the UI states plainly.
 *
 * Pure except for the injected `reader` — the block sampling and the USD math are
 * unit-tested without an RPC.
 */
import { poolUnitPrice, quoteNumeraire, type PoolPriceReader } from "./numerairePrice";
import type { Numeraire } from "./numeraires";

export interface CoinUsdPoint {
  /** Block the price was read at. */
  blockNumber: bigint;
  priceUsd: number;
}

export interface CoinUsdSeries {
  points: CoinUsdPoint[];
  /** The block the newest point was read at — the anchor for timestamping. */
  latestBlock: bigint;
  /** USD per whole numeraire unit used for every point (held flat — see file doc). */
  usdPerNumeraire: number;
}

/**
 * Sample `points` evenly-spaced blocks over the last `spanBlocks`, newest last.
 *
 * Returns null only when the whole series is unavailable (numeraire unpriceable,
 * or the latest block cannot be read). Individual blocks that fail to read are
 * dropped, so a short-lived RPC error thins the line rather than blanking it. A
 * coin younger than the window simply yields fewer points (reads before its pool
 * existed return a zero/again-null price and are dropped).
 */
export async function coinUsdSeriesViaNumeraire(params: {
  coinAddress: string;
  coinDecimals: number;
  numeraire: Numeraire;
  coinPoolId: `0x${string}`;
  reader: PoolPriceReader;
  ethPriceUsd: number;
  /** How many points to plot. Default 48. */
  points?: number;
  /** Total lookback in blocks. Default 43200 (~24h on Base at ~2s/block). */
  spanBlocks?: bigint;
}): Promise<CoinUsdSeries | null> {
  const {
    coinAddress,
    coinDecimals,
    numeraire,
    coinPoolId,
    reader,
    ethPriceUsd,
    points = 48,
    spanBlocks = BigInt(43_200),
  } = params;
  if (!(ethPriceUsd > 0) || points < 2) return null;

  // USD per numeraire, priced once (see file doc for why it is held flat).
  const q = await quoteNumeraire(numeraire, { reader, ethPriceUsd });
  if (!q || !(q.usdPerUnit > 0)) return null;
  const usdPerNumeraire = q.usdPerUnit;

  let latest: bigint;
  try {
    latest = await reader.latestBlockNumber();
  } catch {
    return null;
  }

  // Oldest → newest block numbers. `step` is at least 1 so points stay distinct
  // even on a chain with fewer blocks behind us than the requested span.
  const step = spanBlocks / BigInt(points - 1) || BigInt(1);
  const start = latest > spanBlocks ? latest - spanBlocks : BigInt(0);
  const blocks: bigint[] = [];
  for (let i = 0; i < points; i++) {
    const b = start + step * BigInt(i);
    blocks.push(b > latest ? latest : b);
  }

  const sampled = await Promise.all(
    blocks.map(async (blockNumber) => {
      let sqrtPriceX96: bigint | null;
      try {
        sqrtPriceX96 = await reader.sqrtPriceX96At(coinPoolId, blockNumber);
      } catch {
        return null;
      }
      if (sqrtPriceX96 === null) return null;

      const numerairePerCoin = poolUnitPrice({
        sqrtPriceX96,
        baseAddress: coinAddress,
        baseDecimals: coinDecimals,
        quoteAddress: numeraire.address,
        quoteDecimals: numeraire.decimals,
      });
      if (numerairePerCoin === null) return null;

      const priceUsd = numerairePerCoin * usdPerNumeraire;
      if (!Number.isFinite(priceUsd) || priceUsd <= 0) return null;
      return { blockNumber, priceUsd } as CoinUsdPoint;
    }),
  );

  const filtered = sampled.filter((p): p is CoinUsdPoint => p !== null);
  if (filtered.length < 2) return null;

  return { points: filtered, latestBlock: latest, usdPerNumeraire };
}
