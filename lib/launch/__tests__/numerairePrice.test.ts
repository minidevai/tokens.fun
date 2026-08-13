import { describe, it, expect, beforeEach, vi } from "vitest";

import {
  NVDA_ROBINHOOD,
  WETH_ROBINHOOD,
  getNumeraire,
  defaultNumeraire,
  type Numeraire,
} from "@/lib/launch/numeraires";
import {
  TWAP_MIN_SAMPLES,
  TWAP_SAMPLE_COUNT,
  clearNumeraireQuoteCache,
  geometricMean,
  numeraireEthPerUnit,
  poolUnitPrice,
  quoteNumeraire,
  rawToWholeUnits,
  valueRawUsd,
  type PoolPriceReader,
} from "@/lib/launch/numerairePrice";

const ETH_USD = 1883;

/** sqrtPriceX96 encoding a raw currency1-per-currency0 price. */
function sqrtPriceX96For(rawPrice: number): bigint {
  return BigInt(Math.round(Math.sqrt(rawPrice) * 2 ** 96));
}

/**
 * A reader that serves `prices` newest-first: prices[0] is the latest block's
 * sample, prices[1] the next one back, and so on. `null` entries simulate a
 * block whose state the RPC could not serve (non-archive node).
 */
function fakeReader(prices: (number | null)[], latest = BigInt(30_000_000)) {
  const seen: bigint[] = [];
  const reader: PoolPriceReader = {
    latestBlockNumber: async () => latest,
    sqrtPriceX96At: async (_poolId, blockNumber) => {
      seen.push(blockNumber);
      const index = seen.length - 1;
      const price = prices[index];
      return price === null || price === undefined ? null : sqrtPriceX96For(price);
    },
  };
  return { reader, seen };
}

/** A reader that explodes if touched — proves the WETH path does zero RPC. */
const forbiddenReader: PoolPriceReader = {
  latestBlockNumber: async () => {
    throw new Error("reader must not be called");
  },
  sqrtPriceX96At: async () => {
    throw new Error("reader must not be called");
  },
};

const weth = defaultNumeraire(8453);
const mini = getNumeraire(4663, NVDA_ROBINHOOD) as Numeraire;

/**
 * NVDA/WETH pool. WETH (0x42..) sorts BEFORE NVDA (0x53..), so WETH is
 * currency0 and the raw pool price is "NVDA raw per WETH raw".
 * NVDA at ~$0.0000013 and ETH at $1883 => ~1.449e9 NVDA per ETH.
 */
const NVDA_PER_ETH = 1.4485e9;
const EXPECTED_NVDA_ETH = 1 / NVDA_PER_ETH; // ~6.9e-10 ETH per NVDA
const EXPECTED_NVDA_USD = EXPECTED_NVDA_ETH * ETH_USD; // ~$0.0000013

beforeEach(() => {
  clearNumeraireQuoteCache();
});

describe("rawToWholeUnits", () => {
  const cases: [string, bigint | string, number, number][] = [
    ["18 decimals, one whole unit", BigInt("1000000000000000000"), 18, 1],
    ["18 decimals, fractional", BigInt("2500000000000000000"), 18, 2.5],
    ["6 decimals, one whole unit", BigInt(1_000_000), 6, 1],
    ["6 decimals is NOT read as 18", BigInt(1_000_000), 6, 1],
    ["zero", BigInt(0), 18, 0],
    ["accepts a decimal string", "1000000", 6, 1],
    ["0 decimals", BigInt(7), 0, 7],
  ];

  it.each(cases)("%s", (_name, raw, decimals, expected) => {
    expect(rawToWholeUnits(raw, decimals)).toBeCloseTo(expected, 12);
  });

  it("does not silently treat a 6-decimal amount as 18-decimal", () => {
    // The exact silent-money bug class: 1 USDC read as 1e-12 WETH.
    expect(rawToWholeUnits(BigInt(1_000_000), 6)).not.toBeCloseTo(
      rawToWholeUnits(BigInt(1_000_000), 18),
      18,
    );
  });
});

describe("poolUnitPrice", () => {
  // rawPrice is always currency1-raw per currency0-raw.
  const LOW = "0x1111111111111111111111111111111111111111";
  const HIGH = "0xffffffffffffffffffffffffffffffffffffffff";

  it("prices the base token when it is currency0 (both 18 decimals)", () => {
    // 3000 HIGH per LOW
    const p = poolUnitPrice({
      sqrtPriceX96: sqrtPriceX96For(3000),
      baseAddress: LOW,
      baseDecimals: 18,
      quoteAddress: HIGH,
      quoteDecimals: 18,
    });
    expect(p).toBeCloseTo(3000, 6);
  });

  it("inverts when the base token is currency1 (both 18 decimals)", () => {
    const p = poolUnitPrice({
      sqrtPriceX96: sqrtPriceX96For(3000),
      baseAddress: HIGH,
      baseDecimals: 18,
      quoteAddress: LOW,
      quoteDecimals: 18,
    });
    expect(p).toBeCloseTo(1 / 3000, 12);
  });

  it("scales for a 6-decimal quote token when the base is currency0", () => {
    // Raw price 3000e-12 means 3000 whole quote units (6 dec) per whole base
    // unit (18 dec). Reading it without the decimal shift gives 3e-9 — wrong
    // by 1e12.
    const rawPrice = 3000 * 10 ** (6 - 18);
    const p = poolUnitPrice({
      sqrtPriceX96: sqrtPriceX96For(rawPrice),
      baseAddress: LOW,
      baseDecimals: 18,
      quoteAddress: HIGH,
      quoteDecimals: 6,
    });
    expect(p).toBeCloseTo(3000, 3);
  });

  it("scales for a 6-decimal quote token when the base is currency1", () => {
    // currency0 = HIGH? no: LOW sorts first, so with base=HIGH the quote (LOW)
    // is currency0 and rawPrice is HIGH-raw per LOW-raw.
    const rawPrice = (1 / 3000) * 10 ** (18 - 6);
    const p = poolUnitPrice({
      sqrtPriceX96: sqrtPriceX96For(rawPrice),
      baseAddress: HIGH,
      baseDecimals: 18,
      quoteAddress: LOW,
      quoteDecimals: 6,
    });
    expect(p).toBeCloseTo(3000, 3);
  });

  it("is case-insensitive about currency ordering", () => {
    const lower = poolUnitPrice({
      sqrtPriceX96: sqrtPriceX96For(3000),
      baseAddress: LOW,
      baseDecimals: 18,
      quoteAddress: HIGH,
      quoteDecimals: 18,
    });
    const upper = poolUnitPrice({
      sqrtPriceX96: sqrtPriceX96For(3000),
      baseAddress: LOW.toUpperCase().replace("0X", "0x"),
      baseDecimals: 18,
      quoteAddress: HIGH.toUpperCase().replace("0X", "0x"),
      quoteDecimals: 18,
    });
    expect(upper).toBeCloseTo(lower!, 12);
  });

  it("returns null for a zero / uninitialised pool price", () => {
    expect(
      poolUnitPrice({
        sqrtPriceX96: BigInt(0),
        baseAddress: LOW,
        baseDecimals: 18,
        quoteAddress: HIGH,
        quoteDecimals: 18,
      }),
    ).toBeNull();
  });
});

describe("geometricMean", () => {
  it("returns the single value for one sample", () => {
    expect(geometricMean([7])).toBeCloseTo(7, 12);
  });

  it("is the log-space average (a real TWAP aggregator), not the arithmetic mean", () => {
    expect(geometricMean([1, 100])).toBeCloseTo(10, 9);
    expect(geometricMean([1, 100])).not.toBeCloseTo(50.5, 1);
  });

  it("returns null when any sample is non-positive", () => {
    expect(geometricMean([1, 0])).toBeNull();
    expect(geometricMean([])).toBeNull();
  });
});

describe("numeraireEthPerUnit — WETH", () => {
  it("is exactly 1 and performs ZERO on-chain reads", async () => {
    const value = await numeraireEthPerUnit(weth, { reader: forbiddenReader });
    expect(value).toEqual({ ethPerUnit: 1, method: "native-eth", samples: 0 });
  });
});

describe("numeraireEthPerUnit — NVDA (v4 pool priced against WETH)", () => {
  it("prices NVDA through the pool, NOT at the ETH price", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    const value = await numeraireEthPerUnit(mini, { reader });

    expect(value).not.toBeNull();
    expect(value!.method).toBe("v4-twap");
    expect(value!.samples).toBe(TWAP_SAMPLE_COUNT);
    expect(value!.ethPerUnit).toBeCloseTo(EXPECTED_NVDA_ETH, 15);
    // The bug: NVDA valued as if one NVDA were one ETH.
    expect(value!.ethPerUnit).not.toBeCloseTo(1, 6);
  });

  it("samples several DISTINCT historical blocks, not just the latest", async () => {
    const { reader, seen } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    await numeraireEthPerUnit(mini, { reader });

    expect(seen.length).toBe(TWAP_SAMPLE_COUNT);
    expect(new Set(seen.map(String)).size).toBe(TWAP_SAMPLE_COUNT);
    // Spans a real window backwards from the head block.
    expect(seen[0] - seen[seen.length - 1]).toBeGreaterThan(BigInt(0));
  });

  it("dampens a single-block price spike (spot would not)", async () => {
    // Newest block manipulated 100x; the other five are honest.
    const prices = [NVDA_PER_ETH / 100, ...Array(TWAP_SAMPLE_COUNT - 1).fill(NVDA_PER_ETH)];
    const { reader } = fakeReader(prices);
    const value = await numeraireEthPerUnit(mini, { reader });

    expect(value).not.toBeNull();
    const spot = 1 / (NVDA_PER_ETH / 100); // what a spot read would have produced
    // A spot read would report 100x. The TWAP must be far closer to honest.
    expect(value!.ethPerUnit).toBeLessThan(spot / 10);
    expect(value!.ethPerUnit / EXPECTED_NVDA_ETH).toBeLessThan(2.2);
  });

  it("FAILS CLOSED (null) when no sample can be read", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(null));
    expect(await numeraireEthPerUnit(mini, { reader })).toBeNull();
  });

  it("FAILS CLOSED (null) with fewer than the minimum sample count", async () => {
    const prices: (number | null)[] = Array(TWAP_SAMPLE_COUNT).fill(null);
    for (let i = 0; i < TWAP_MIN_SAMPLES - 1; i++) prices[i] = NVDA_PER_ETH;
    const { reader } = fakeReader(prices);
    expect(await numeraireEthPerUnit(mini, { reader })).toBeNull();
  });

  it("FAILS CLOSED (null) when the reader throws", async () => {
    const reader: PoolPriceReader = {
      latestBlockNumber: async () => {
        throw new Error("rpc down");
      },
      sqrtPriceX96At: async () => null,
    };
    expect(await numeraireEthPerUnit(mini, { reader })).toBeNull();
  });

  it("caches the on-chain read for the TTL (a metered call, not per-request)", async () => {
    const first = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    await numeraireEthPerUnit(mini, { reader: first.reader });
    expect(first.seen.length).toBe(TWAP_SAMPLE_COUNT);

    const second = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    await numeraireEthPerUnit(mini, { reader: second.reader });
    expect(second.seen.length).toBe(0);
  });

  it("does not cache a failed read", async () => {
    const failing = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(null));
    expect(await numeraireEthPerUnit(mini, { reader: failing.reader })).toBeNull();

    const ok = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    const value = await numeraireEthPerUnit(mini, { reader: ok.reader });
    expect(value?.ethPerUnit).toBeCloseTo(EXPECTED_NVDA_ETH, 15);
  });
});

describe("quoteNumeraire", () => {
  it("values WETH at exactly the ETH price (unchanged behaviour)", async () => {
    const quote = await quoteNumeraire(weth, { ethPriceUsd: ETH_USD, reader: forbiddenReader });
    expect(quote).not.toBeNull();
    expect(quote!.usdPerUnit).toBe(ETH_USD);
    expect(quote!.ethPerUnit).toBe(1);
    expect(quote!.decimals).toBe(18);
    expect(quote!.symbol).toBe("WETH");
  });

  it("does NOT value NVDA at the ETH price (the ~1.4-billion-times bug)", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    const quote = await quoteNumeraire(mini, { ethPriceUsd: ETH_USD, reader });

    expect(quote).not.toBeNull();
    expect(quote!.usdPerUnit).toBeCloseTo(EXPECTED_NVDA_USD, 9);
    expect(quote!.symbol).toBe("NVDA");
    expect(quote!.decimals).toBe(18);
    // Guard the magnitude explicitly: NVDA must be ~1e9 times cheaper than ETH.
    expect(ETH_USD / quote!.usdPerUnit).toBeGreaterThan(1e8);
  });

  it("FAILS CLOSED (null) when the ETH price is unavailable — never falls back", async () => {
    expect(await quoteNumeraire(weth, { ethPriceUsd: 0, reader: forbiddenReader })).toBeNull();
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    expect(await quoteNumeraire(mini, { ethPriceUsd: 0, reader })).toBeNull();
  });

  it("does not spend a metered pool read when the ETH price is already missing", async () => {
    const { reader, seen } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    expect(await quoteNumeraire(mini, { ethPriceUsd: 0, reader })).toBeNull();
    expect(seen.length).toBe(0);
  });

  it("FAILS CLOSED (null) when the pool price is unavailable — never falls back to ETH", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(null));
    const quote = await quoteNumeraire(mini, { ethPriceUsd: ETH_USD, reader });
    expect(quote).toBeNull();
  });
});

describe("valueRawUsd", () => {
  it("values an 18-decimal numeraire amount", () => {
    expect(valueRawUsd(BigInt("2000000000000000000"), 18, 1883)).toBeCloseTo(3766, 6);
  });

  it("values a 6-decimal numeraire amount without the 18-decimal assumption", () => {
    expect(valueRawUsd(BigInt(2_000_000), 6, 1)).toBeCloseTo(2, 9);
    // The 18-decimal assumption would have produced ~2e-12.
    expect(valueRawUsd(BigInt(2_000_000), 6, 1)).not.toBeCloseTo(2e-12, 12);
  });

  it("returns null (not 0) when the unit price is unknown", () => {
    expect(valueRawUsd(BigInt("2000000000000000000"), 18, null)).toBeNull();
  });

  it("returns 0 for zero fees even without a price", () => {
    expect(valueRawUsd(BigInt(0), 18, null)).toBe(0);
  });
});

describe("registry wiring", () => {
  it("NVDA is priced through the NVDA/WETH v4 pool id from the registry", () => {
    expect(mini.priceSource.kind).toBe("v4-twap");
    expect(getNumeraire(4663, WETH_ROBINHOOD)?.priceSource.kind).toBe("native-eth");
  });

  it("requires more than one sample so a quote can never be a bare spot read", () => {
    expect(TWAP_MIN_SAMPLES).toBeGreaterThan(1);
    expect(TWAP_SAMPLE_COUNT).toBeGreaterThanOrEqual(TWAP_MIN_SAMPLES);
  });
});

// Silence unused-import lint for vi when not otherwise used.
void vi;
