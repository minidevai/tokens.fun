import { describe, it, expect, beforeEach } from "vitest";
import { coinUsdSeriesViaNumeraire } from "../numeraireCoinSeries";
import { clearNumeraireQuoteCache, type PoolPriceReader } from "../numerairePrice";
import { getNumeraire, NVDAC_BASE, type Numeraire } from "../numeraires";

const ETH_USD = 2521;
const COIN = "0xcccccccccccccccccccccccccccccccccccccccc";
const COIN_POOL = "0xc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01d" as `0x${string}`;
const LATEST = BigInt(30_000_000);

const nvdac = getNumeraire(8453, NVDAC_BASE) as Numeraire;

function sqrtPriceX96For(rawPrice: number): bigint {
  return BigInt(Math.round(Math.sqrt(rawPrice) * 2 ** 96));
}

/**
 * NVDAc/USDC held constant (213 USDC per NVDAc); the coin/NVDAc ratio RISES with
 * block, so the coin's USD price should climb monotonically across the window.
 */
function risingReader(opts?: Partial<PoolPriceReader>): PoolPriceReader {
  const nvdacPool = nvdac.priceSource.kind === "v4-twap" ? nvdac.priceSource.poolId : "0x";
  return {
    latestBlockNumber: async () => LATEST,
    sqrtPriceX96At: async (poolId, blockNumber) => {
      if (poolId === nvdacPool) return sqrtPriceX96For(100 / 213);
      if (poolId === COIN_POOL) {
        // 0.01 NVDAc per coin at the oldest sampled block, doubling by the newest.
        const span = 40_000;
        const oldest = LATEST - BigInt(span);
        const frac = Number(blockNumber - oldest) / span; // 0 → 1
        return sqrtPriceX96For(1e12 * (1 + frac));
      }
      return null;
    },
    ...opts,
  };
}

beforeEach(() => clearNumeraireQuoteCache());

describe("coinUsdSeriesViaNumeraire", () => {
  it("samples the window newest-last and captures price movement", async () => {
    const series = await coinUsdSeriesViaNumeraire({
      coinAddress: COIN,
      coinDecimals: 18,
      numeraire: nvdac,
      coinPoolId: COIN_POOL,
      reader: risingReader(),
      ethPriceUsd: ETH_USD,
      points: 5,
      spanBlocks: BigInt(40_000),
    });
    expect(series).not.toBeNull();
    expect(series!.points).toHaveLength(5);
    // Blocks strictly ascending, ending at latest.
    const blocks = series!.points.map((p) => p.blockNumber);
    for (let i = 1; i < blocks.length; i++) expect(blocks[i] > blocks[i - 1]).toBe(true);
    expect(blocks[blocks.length - 1]).toBe(LATEST);
    // The coin↔NVDAc ratio doubles across the window, so the derived USD price
    // moves ~2x and monotonically. Direction depends on address sort order
    // (poolUnitPrice inverts when the coin is currency1), so assert magnitude +
    // monotonicity rather than a fixed direction.
    const prices = series!.points.map((p) => p.priceUsd);
    const rising = prices[prices.length - 1] > prices[0];
    for (let i = 1; i < prices.length; i++) {
      expect(rising ? prices[i] > prices[i - 1] : prices[i] < prices[i - 1]).toBe(true);
    }
    const hi = Math.max(prices[0], prices[prices.length - 1]);
    const lo = Math.min(prices[0], prices[prices.length - 1]);
    expect(hi / lo).toBeGreaterThan(1.8);
    // usdPerNumeraire is the current NVDAc/USD (~$213).
    expect(series!.usdPerNumeraire).toBeCloseTo(213, 0);
  });

  it("returns null when the numeraire cannot be priced (no ETH/USD)", async () => {
    const series = await coinUsdSeriesViaNumeraire({
      coinAddress: COIN,
      coinDecimals: 18,
      numeraire: nvdac,
      coinPoolId: COIN_POOL,
      reader: risingReader(),
      ethPriceUsd: 0,
    });
    expect(series).toBeNull();
  });

  it("drops unreadable blocks and returns null if fewer than two survive", async () => {
    const nvdacPool = nvdac.priceSource.kind === "v4-twap" ? nvdac.priceSource.poolId : "0x";
    // Coin pool always unreadable → only the numeraire pool answers → no coin points.
    const reader: PoolPriceReader = {
      latestBlockNumber: async () => LATEST,
      sqrtPriceX96At: async (poolId) =>
        poolId === nvdacPool ? sqrtPriceX96For(100 / 213) : null,
    };
    const series = await coinUsdSeriesViaNumeraire({
      coinAddress: COIN,
      coinDecimals: 18,
      numeraire: nvdac,
      coinPoolId: COIN_POOL,
      reader,
      ethPriceUsd: ETH_USD,
      points: 6,
      spanBlocks: BigInt(40_000),
    });
    expect(series).toBeNull();
  });
});
