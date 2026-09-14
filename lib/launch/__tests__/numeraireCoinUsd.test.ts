import { describe, it, expect, beforeEach } from "vitest";
import { coinUsdViaNumeraire } from "../numeraireCoinUsd";
import { clearNumeraireQuoteCache, type PoolPriceReader } from "../numerairePrice";
import { getNumeraire, NVDAC_BASE, type Numeraire } from "../numeraires";

const ETH_USD = 2521;
const COIN = "0xcccccccccccccccccccccccccccccccccccccccc";
const COIN_POOL = "0xc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01dc01d" as `0x${string}`;

const nvdac = getNumeraire(8453, NVDAC_BASE) as Numeraire; // poolId = NVDAC_USDC_POOL_ID, 8-dp

function sqrtPriceX96For(rawPrice: number): bigint {
  return BigInt(Math.round(Math.sqrt(rawPrice) * 2 ** 96));
}

/**
 * Serves two pools by id:
 *  - the NVDAc/USDC pool at RAW=100/213 → 213 USDC per NVDAc
 *  - the coin/NVDAc pool at RAW=1e12 → 0.01 NVDAc per coin
 * So coin USD = 0.01 × 213 = $2.13.
 */
function reader(): PoolPriceReader {
  const nvdacPool = nvdac.priceSource.kind === "v4-twap" ? nvdac.priceSource.poolId : "0x";
  return {
    latestBlockNumber: async () => BigInt(30_000_000),
    sqrtPriceX96At: async (poolId) => {
      if (poolId === nvdacPool) return sqrtPriceX96For(100 / 213);
      if (poolId === COIN_POOL) return sqrtPriceX96For(1e12);
      return null;
    },
  };
}

beforeEach(() => clearNumeraireQuoteCache());

describe("coinUsdViaNumeraire", () => {
  it("prices a stock-paired coin: coin-in-numeraire × numeraire-USD", async () => {
    const out = await coinUsdViaNumeraire({
      coinAddress: COIN,
      coinDecimals: 18,
      numeraire: nvdac,
      coinPoolId: COIN_POOL,
      reader: reader(),
      ethPriceUsd: ETH_USD,
    });
    expect(out).not.toBeNull();
    expect(out!.priceUsd).toBeCloseTo(2.13, 1);
  });

  it("fails closed when the coin pool is unreadable", async () => {
    const r: PoolPriceReader = { ...reader(), sqrtPriceX96At: async () => null };
    const out = await coinUsdViaNumeraire({
      coinAddress: COIN, coinDecimals: 18, numeraire: nvdac, coinPoolId: COIN_POOL, reader: r, ethPriceUsd: ETH_USD,
    });
    expect(out).toBeNull();
  });

  it("fails closed without an ETH/USD price", async () => {
    const out = await coinUsdViaNumeraire({
      coinAddress: COIN, coinDecimals: 18, numeraire: nvdac, coinPoolId: COIN_POOL, reader: reader(), ethPriceUsd: 0,
    });
    expect(out).toBeNull();
  });
});
