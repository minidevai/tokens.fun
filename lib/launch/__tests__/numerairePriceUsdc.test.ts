import { describe, it, expect, beforeEach } from "vitest";
import {
  numeraireEthPerUnit,
  quoteNumeraire,
  clearNumeraireQuoteCache,
  numeraireNeedsEthPrice,
  type PoolPriceReader,
} from "../numerairePrice";
import type { Numeraire } from "../numeraires";

const ETH_USD = 2521;
const NVDAc = "0xb20000000000000000000078ee7ce2fe4908108c";

function sqrtPriceX96For(rawPrice: number): bigint {
  return BigInt(Math.round(Math.sqrt(rawPrice) * 2 ** 96));
}
/** Every sample returns the same price → ≥ TWAP_MIN_SAMPLES identical reads. */
function fakeReader(rawPrice: number): PoolPriceReader {
  return {
    latestBlockNumber: async () => BigInt(30_000_000),
    sqrtPriceX96At: async () => sqrtPriceX96For(rawPrice),
  };
}

// USDC-quoted NVDAc (8-dp), the real Phase-0 pool (fee 9900 / spacing 99 / hookless).
const nvdac: Numeraire = {
  address: NVDAc,
  symbol: "NVDAc",
  decimals: 8,
  chainId: 8453,
  status: "experimental",
  priceSource: {
    kind: "v4-twap",
    poolId: "0xb21769526e3a0814752628ec6c6e08efc883a025a18c64ee3ad376aa67728a18",
    quote: "usdc",
    bridge: { fee: 9900, tickSpacing: 99, hooks: "0x0000000000000000000000000000000000000000" },
  },
  display: "twap-usd",
};

// USDC (0x8335..) < NVDAc (0xb200..) ⇒ USDC is currency0, raw price = NVDAc_raw/USDC_raw.
// 1 NVDAc (1e8 raw) = 213 USDC (213e6 raw) ⇒ raw = (1e8)/(213e6)... inverse handled by
// poolUnitPrice: raw = 100/213 makes base-in-quote resolve to 213 USDC per NVDAc.
const RAW = 100 / 213;

beforeEach(() => clearNumeraireQuoteCache());

describe("USDC-quoted numeraire pricing", () => {
  it("prices an 8-dp stock via its USDC pool and converts to ETH", async () => {
    const eth = await numeraireEthPerUnit(nvdac, { reader: fakeReader(RAW), ethPriceUsd: ETH_USD });
    expect(eth).not.toBeNull();
    expect(eth!.ethPerUnit).toBeCloseTo(213 / ETH_USD, 4); // ~0.0845 ETH per NVDAc
  });

  it("yields ~$213 USD per unit — the 6-dp quote is used, not mis-scaled by 1e12", async () => {
    const q = await quoteNumeraire(nvdac, { reader: fakeReader(RAW), ethPriceUsd: ETH_USD });
    expect(q).not.toBeNull();
    expect(q!.usdPerUnit).toBeCloseTo(213, 0);
    expect(q!.usdPerUnit).toBeLessThan(1e6); // a 18-dp misread would be ~10^12 too large
  });

  it("fails closed without an ETH/USD price (never emits a USD figure as if ETH)", async () => {
    const eth = await numeraireEthPerUnit(nvdac, { reader: fakeReader(RAW) });
    expect(eth).toBeNull();
  });

  it("numeraireNeedsEthPrice is true for a usdc-quoted numeraire", () => {
    expect(numeraireNeedsEthPrice(nvdac)).toBe(true);
  });
});
