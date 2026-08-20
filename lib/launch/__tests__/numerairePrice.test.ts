import { describe, it, expect, beforeEach, vi } from "vitest";

import {
  NVDA_ROBINHOOD,
  USDG_ROBINHOOD,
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
  numeraireRawToWeiEquivalent,
  priceNumeraireChecked,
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

/* -------------------------------------------------------------------------- */
/*                    Peg sanity bound (stablecoin numeraires)                 */
/* -------------------------------------------------------------------------- */

/**
 * USDG is the first numeraire with an INDEPENDENT price reference.
 *
 * For NVDA/TSLA/COIN the pool TWAP is the only thing we know, so a manipulated
 * or stale read is undetectable and silently sets the launch tick of a real
 * pool. USDG is pegged to a dollar, so a TWAP that disagrees with the peg is
 * evidence the read is wrong, not evidence the price moved. Deploying is
 * irreversible, so that evidence has to fail the launch, not decorate it.
 *
 * Band is +/-10% (1000 bps). Ordinary peg noise is a few tens of bps; this is
 * aimed at a broken read, not at a real depeg.
 *
 * Pool geometry: native ETH (0x0) sorts before USDG (0x5fc5...), so currency0
 * is native and the raw price is "USDG raw per ETH raw" = usdgPerEth * 1e-12.
 */
describe("numeraireEthPerUnit — peg sanity bound", () => {
  const usdg = getNumeraire(4663, USDG_ROBINHOOD) as Numeraire;

  /** Raw pool price for a given USD value of one USDG. */
  const rawFor = (usdgUsd: number) => (ETH_USD / usdgUsd) * 1e-12;

  it("accepts a TWAP that agrees with the dollar peg", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    const value = await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD });

    expect(value).not.toBeNull();
    expect(value!.ethPerUnit * ETH_USD).toBeCloseTo(1.0, 6);
  });

  it("accepts ordinary peg noise at $0.97 and $1.03", async () => {
    for (const usd of [0.97, 1.03]) {
      const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(usd)));
      const value = await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD });
      expect(value, `expected $${usd} to be within the band`).not.toBeNull();
    }
  });

  it("REFUSES a TWAP implying USDG is worth $0.80", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(0.8)));
    expect(await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD })).toBeNull();
  });

  it("REFUSES a TWAP implying USDG is worth $1.40", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.4)));
    expect(await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD })).toBeNull();
  });

  /**
   * A wholly broken read (inverted price, wrong decimals, wrong pool) lands
   * orders of magnitude away. This is the case the bound actually exists for.
   */
  it("REFUSES a read that is off by orders of magnitude", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1e-6)));
    expect(await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD })).toBeNull();
  });

  /**
   * Fail closed: without an ETH/USD price the bound cannot be evaluated, and an
   * unverifiable price on a pegged numeraire must not reach the launch tick.
   */
  it("REFUSES to price a pegged numeraire when ETH/USD is unavailable", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    expect(await numeraireEthPerUnit(usdg, { reader })).toBeNull();
  });

  /** The equities have no peg, so nothing about their behaviour may change. */
  it("leaves an unpegged numeraire completely unaffected", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    const value = await numeraireEthPerUnit(mini, { reader });

    expect(value).not.toBeNull();
    expect(value!.ethPerUnit).toBeCloseTo(EXPECTED_NVDA_ETH, 15);
  });

  /**
   * Guards the ORDERING of the peg check against the cache write. If
   * `ethPerUnitCache.set` were moved above the `withinPeg` guard, the rejected
   * $0.50 price would be pinned for the whole TTL and the next call would serve
   * it from cache — non-null, and catastrophically wrong.
   *
   * Asserting `not.toBeNull()` here would be worthless: a poisoned cache
   * returns a non-null value. The assertion has to be on the VALUE.
   */
  it("does not cache a peg-rejected read", async () => {
    const bad = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(0.5)));
    expect(await numeraireEthPerUnit(usdg, { reader: bad.reader, ethPriceUsd: ETH_USD })).toBeNull();

    const good = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    const value = await numeraireEthPerUnit(usdg, { reader: good.reader, ethPriceUsd: ETH_USD });
    expect(value).not.toBeNull();
    // The rejected $0.50 must not survive anywhere in the returned number.
    expect(value!.ethPerUnit * ETH_USD).toBeCloseTo(1.0, 6);
  });

  /**
   * The bound must survive a CACHE HIT, not just a cache miss.
   *
   * A cached ethPerUnit was in-band against the ETH/USD price at the time it was
   * written. ETH/USD moves independently, so the same cached number can drift
   * out of band inside the TTL. Returning it unchecked would honour the peg for
   * the first read of every 5-minute window and ignore it for the rest.
   */
  it("re-checks the peg on a cached value, not only on a fresh read", async () => {
    const { reader, seen } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    expect(await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD })).not.toBeNull();
    const readsAfterFirst = seen.length;

    // Same cached ethPerUnit, but ETH/USD has since halved: the cached number
    // now implies USDG is worth ~$0.50.
    const value = await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD / 2 });
    expect(value).toBeNull();
    // and it really was served from cache — no second round of pool reads.
    expect(seen.length).toBe(readsAfterFirst);
  });

  it("still serves a cached value when it is still within the peg", async () => {
    const { reader, seen } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD });
    const readsAfterFirst = seen.length;

    const value = await numeraireEthPerUnit(usdg, { reader, ethPriceUsd: ETH_USD });
    expect(value).not.toBeNull();
    expect(seen.length).toBe(readsAfterFirst);
  });
});

describe("quoteNumeraire — USDG decimals", () => {
  const usdg = getNumeraire(4663, USDG_ROBINHOOD) as Numeraire;

  it("reports SIX decimals so raw fee amounts convert correctly", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill((ETH_USD / 1.0) * 1e-12));
    const quote = await quoteNumeraire(usdg, { reader, ethPriceUsd: ETH_USD });

    expect(quote).not.toBeNull();
    expect(quote!.decimals).toBe(6);
    expect(quote!.usdPerUnit).toBeCloseTo(1.0, 6);
  });

  it("values one whole USDG of fees at about a dollar, not 10^12 dollars", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill((ETH_USD / 1.0) * 1e-12));
    const quote = await quoteNumeraire(usdg, { reader, ethPriceUsd: ETH_USD });

    // 1_000_000 raw = one whole USDG at 6 decimals.
    expect(valueRawUsd(BigInt(1_000_000), quote!.decimals, quote!.usdPerUnit)).toBeCloseTo(1, 6);
  });
});

/* -------------------------------------------------------------------------- */
/*                        priceNumeraireChecked                              */
/* -------------------------------------------------------------------------- */

/**
 * The peg bound needs an ETH/USD price, but the launch paths that set a
 * starting tick call `numeraireEthPerUnit` with no price at all. Left alone
 * that combination fails closed on every USDG launch — safe, but it means the
 * numeraire is admitted and unusable.
 *
 * This wrapper closes the gap in exactly one place, and only pays for it when a
 * numeraire actually declares a peg. WETH and the three equities must add zero
 * calls, because the cost of a launch path is a real product constraint here.
 */
describe("priceNumeraireChecked", () => {
  const usdg = getNumeraire(4663, USDG_ROBINHOOD) as Numeraire;
  const rawFor = (usdgUsd: number) => (ETH_USD / usdgUsd) * 1e-12;

  it("prices a pegged numeraire by fetching ETH/USD itself", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    const value = await priceNumeraireChecked(usdg, {
      reader,
      ethPriceUsdFetcher: async () => ETH_USD,
    });

    expect(value).not.toBeNull();
    expect(value!.ethPerUnit * ETH_USD).toBeCloseTo(1.0, 6);
  });

  it("still applies the peg bound to what it fetched", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(0.5)));
    expect(
      await priceNumeraireChecked(usdg, { reader, ethPriceUsdFetcher: async () => ETH_USD }),
    ).toBeNull();
  });

  it("refuses when ETH/USD cannot be fetched, rather than skipping the bound", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    expect(
      await priceNumeraireChecked(usdg, { reader, ethPriceUsdFetcher: async () => 0 }),
    ).toBeNull();
  });

  it("refuses when the ETH/USD fetch throws", async () => {
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    expect(
      await priceNumeraireChecked(usdg, {
        reader,
        ethPriceUsdFetcher: async () => {
          throw new Error("coingecko down");
        },
      }),
    ).toBeNull();
  });

  it("prefers an ETH/USD price the caller already has over fetching again", async () => {
    let fetched = 0;
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(rawFor(1.0)));
    const value = await priceNumeraireChecked(usdg, {
      reader,
      ethPriceUsd: ETH_USD,
      ethPriceUsdFetcher: async () => {
        fetched += 1;
        return ETH_USD;
      },
    });

    expect(value).not.toBeNull();
    expect(fetched).toBe(0);
  });

  /** The cost constraint: an unpegged numeraire must not pay for ETH/USD. */
  it("does NOT fetch ETH/USD for an unpegged numeraire", async () => {
    let fetched = 0;
    const { reader } = fakeReader(Array(TWAP_SAMPLE_COUNT).fill(NVDA_PER_ETH));
    const value = await priceNumeraireChecked(mini, {
      reader,
      ethPriceUsdFetcher: async () => {
        fetched += 1;
        return ETH_USD;
      },
    });

    expect(value).not.toBeNull();
    expect(value!.ethPerUnit).toBeCloseTo(EXPECTED_NVDA_ETH, 15);
    expect(fetched).toBe(0);
  });

  it("does NOT fetch ETH/USD for WETH, and performs no reads at all", async () => {
    let fetched = 0;
    const value = await priceNumeraireChecked(weth, {
      reader: forbiddenReader,
      ethPriceUsdFetcher: async () => {
        fetched += 1;
        return ETH_USD;
      },
    });

    expect(value).toEqual({ ethPerUnit: 1, method: "native-eth", samples: 0 });
    expect(fetched).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/*                      numeraireRawToWeiEquivalent                            */
/* -------------------------------------------------------------------------- */

/**
 * `deployed_tokens.lifetime_fees_weth` is WETH-DENOMINATED raw wei, not a
 * WETH-token balance. A non-WETH harvest could therefore never be added to it
 * directly (raw NVDA into a wei column is a silent units bug), so those
 * harvests were dropped and merely counted as unattributed.
 *
 * Converting to the ETH equivalent is what the column already means, so it
 * needs no schema change. Two things make it delicate:
 *
 *  - It must stay in BigInt. The naive float route (rawToWholeUnits * ratio *
 *    1e18) overflows Number.MAX_SAFE_INTEGER well inside realistic fee sizes
 *    and silently loses the low digits of a money value.
 *  - It must fail CLOSED. A null price has to leave the ledger untouched, never
 *    credit zero — a written zero is indistinguishable from "no fees earned".
 */
describe("numeraireRawToWeiEquivalent", () => {
  it("converts one whole 6-decimal USDG at 1/1910 ETH into the right wei", () => {
    // 1 USDG -> 1/1910.44 ETH -> ~5.2344e14 wei
    const wei = numeraireRawToWeiEquivalent(BigInt(1_000_000), 6, 1 / 1910.44);
    expect(wei).not.toBeNull();
    expect(Number(wei) / 1e18).toBeCloseTo(1 / 1910.44, 12);
  });

  it("is exact for WETH — 18 decimals at a ratio of 1 is the identity", () => {
    const raw = BigInt("1234567890123456789");
    expect(numeraireRawToWeiEquivalent(raw, 18, 1)).toBe(raw);
  });

  /**
   * The float route would lose precision here. 1e12 whole USDG is absurd as a
   * fee, but the same overflow starts biting far lower, and this is a ledger.
   */
  it("keeps full precision on an amount that would overflow float maths", () => {
    const raw = BigInt("1000000000000000000"); // 1e12 whole USDG at 6dp
    const wei = numeraireRawToWeiEquivalent(raw, 6, 1) as bigint;
    // 1e12 whole units at a 1:1 ratio is 1e12 ETH = 1e30 wei, exactly.
    expect(wei).toBe(BigInt("1000000000000000000000000000000"));
  });

  it("returns 0 for a zero harvest without needing a price", () => {
    expect(numeraireRawToWeiEquivalent(BigInt(0), 6, null)).toBe(BigInt(0));
  });

  it("returns null — never 0 — when the numeraire cannot be priced", () => {
    expect(numeraireRawToWeiEquivalent(BigInt(1_000_000), 6, null)).toBeNull();
  });

  it("returns null on a non-finite or non-positive ratio", () => {
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(numeraireRawToWeiEquivalent(BigInt(1_000_000), 6, bad)).toBeNull();
    }
  });

  it("does not read a 6-decimal amount as if it were 18", () => {
    const asSix = numeraireRawToWeiEquivalent(BigInt(1_000_000), 6, 1) as bigint;
    const asEighteen = numeraireRawToWeiEquivalent(BigInt(1_000_000), 18, 1) as bigint;
    expect(asSix).toBe(BigInt("1000000000000000000"));
    expect(asEighteen).toBe(BigInt(1_000_000));
    expect(asSix / asEighteen).toBe(BigInt(10) ** BigInt(12));
  });
});
