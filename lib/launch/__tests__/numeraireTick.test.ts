import { describe, it, expect } from "vitest";
import { POOL_POSITIONS } from "clanker-sdk";
import {
  CLANKER_DEFAULT_START_TICK,
  DEFAULT_TICK_SPACING,
  marketCapAtTick,
  startingTickForRatio,
  shiftPositions,
  repriceForNumeraire,
} from "../numeraireTick";

/**
 * A Uniswap starting tick encodes a RAW price ratio, not a dollar value. Clanker's
 * default (-230400) is calibrated for a numeraire worth one ETH per unit; against
 * MINI (~1/1,446,967,679 of an ETH) the identical tick priced a real mainnet
 * launch at $0.000013 instead of ~$18.6K — off by the numeraire price ratio
 * exactly. Measured on Base, token 0x1901C72D…58b5.
 *
 * The `decimals !== 18` guard did not catch it: MINI *is* 18 decimals. Decimals
 * were never the risk; value is.
 */

const WETH_ETH_PER_UNIT = 1;
// Measured on the live MINI/WETH v4 pool: 1 WETH = 1,446,967,679 MINI.
const MINI_ETH_PER_UNIT = 1 / 1_446_967_679;

const PROJECT = POOL_POSITIONS.Project as ReadonlyArray<{
  tickLower: number;
  tickUpper: number;
  positionBps: number;
}>;

describe("marketCapAtTick — inverse of the SDK's tick maths", () => {
  it("reproduces the ~9.87 numeraire-unit cap the default tick encodes", () => {
    // getTickFromMarketCapStable: price = mcap / 10^(29 - decimals)
    expect(marketCapAtTick(CLANKER_DEFAULT_START_TICK, 18)).toBeCloseTo(9.8709, 3);
  });

  it("matches what a WETH launch actually starts at today", () => {
    // 9.8709 WETH — at ~$1,883/ETH that is ~$18.6K, the figure the product quotes.
    const capWeth = marketCapAtTick(CLANKER_DEFAULT_START_TICK, 18);
    expect(capWeth * 1883.045).toBeGreaterThan(17_000);
    expect(capWeth * 1883.045).toBeLessThan(20_000);
  });
});

describe("startingTickForRatio", () => {
  it("returns the untouched default for a one-ETH-per-unit numeraire (WETH)", () => {
    // The WETH path must not merely be close — it must be the SAME integer, or
    // every existing launch changes.
    expect(startingTickForRatio(WETH_ETH_PER_UNIT)).toBe(CLANKER_DEFAULT_START_TICK);
  });

  it("moves the tick up for a numeraire worth far less than an ETH", () => {
    // A cheaper numeraire means MORE units per coin, so a higher tick.
    expect(startingTickForRatio(MINI_ETH_PER_UNIT)).toBe(-19600);
  });

  it("always lands on a tickSpacing multiple", () => {
    for (const r of [1, MINI_ETH_PER_UNIT, 1e-3, 1e-6, 12.5]) {
      expect(Math.abs(startingTickForRatio(r) % DEFAULT_TICK_SPACING)).toBe(0);
    }
  });

  it("refuses a price that cannot be used, rather than guessing", () => {
    // Fail closed: a bad price must not silently produce a default-priced launch.
    // Assert the MESSAGE, not merely that it throws: without the input guard the
    // downstream tick-range check still throws (0 -> Infinity, -1 -> NaN), so a
    // bare .toThrow() cannot tell the guard is gone — mutation-proven. The guard
    // earns its place by naming the bad input instead of reporting a tick range.
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(() => startingTickForRatio(bad)).toThrow(/ethPerNumeraireUnit must be a positive/i);
    }
  });

  it("refuses a ratio that would push the curve outside Uniswap's tick range", () => {
    expect(() => startingTickForRatio(1e-60)).toThrow(/tick range|out of range/i);
  });
});

describe("shiftPositions", () => {
  it("is a no-op for delta 0 — the WETH curve is untouched", () => {
    expect(shiftPositions(PROJECT, 0)).toEqual(PROJECT);
  });

  it("translates every bound by the delta and preserves the shape", () => {
    const shifted = shiftPositions(PROJECT, 210_800);
    shifted.forEach((p, i) => {
      expect(p.tickLower).toBe(PROJECT[i].tickLower + 210_800);
      expect(p.tickUpper).toBe(PROJECT[i].tickUpper + 210_800);
      // Width is the curve's shape — repricing must not reshape it.
      expect(p.tickUpper - p.tickLower).toBe(PROJECT[i].tickUpper - PROJECT[i].tickLower);
      expect(p.positionBps).toBe(PROJECT[i].positionBps);
    });
  });

  it("keeps liquidity weights summing to 100%", () => {
    const total = shiftPositions(PROJECT, 210_800).reduce((s, p) => s + p.positionBps, 0);
    expect(total).toBe(10_000);
  });

  it("rejects a delta that would break tickSpacing alignment", () => {
    // The SDK refuses positions whose bounds are not multiples of tickSpacing.
    expect(() => shiftPositions(PROJECT, 150)).toThrow(/tickSpacing|aligned/i);
  });
});

describe("repriceForNumeraire — the whole fix", () => {
  it("leaves a WETH launch byte-identical", () => {
    const out = repriceForNumeraire({
      ethPerNumeraireUnit: WETH_ETH_PER_UNIT,
      positions: PROJECT,
    });
    expect(out.tickIfToken0IsClanker).toBe(CLANKER_DEFAULT_START_TICK);
    expect(out.positions).toEqual(PROJECT);
  });

  it("gives a MINI launch the SAME starting market cap in USD as WETH", () => {
    const out = repriceForNumeraire({
      ethPerNumeraireUnit: MINI_ETH_PER_UNIT,
      positions: PROJECT,
    });
    const capInMini = marketCapAtTick(out.tickIfToken0IsClanker, 18);
    const capInEth = capInMini * MINI_ETH_PER_UNIT;
    const wethCapInEth = marketCapAtTick(CLANKER_DEFAULT_START_TICK, 18);
    // Tick granularity is 200, i.e. ~2% per step — match within one step.
    expect(capInEth / wethCapInEth).toBeGreaterThan(0.97);
    expect(capInEth / wethCapInEth).toBeLessThan(1.03);
  });

  it("keeps a position touching the starting tick (the SDK refuses otherwise)", () => {
    // clankerTokenV4 schema: "One position must be touching the starting tick."
    for (const ratio of [WETH_ETH_PER_UNIT, MINI_ETH_PER_UNIT, 1e-5]) {
      const out = repriceForNumeraire({ ethPerNumeraireUnit: ratio, positions: PROJECT });
      expect(out.positions.some((p) => p.tickLower === out.tickIfToken0IsClanker)).toBe(true);
    }
  });

  it("keeps every bound tickSpacing-aligned (the SDK refuses otherwise)", () => {
    const out = repriceForNumeraire({ ethPerNumeraireUnit: MINI_ETH_PER_UNIT, positions: PROJECT });
    for (const p of out.positions) {
      expect(Math.abs(p.tickLower % DEFAULT_TICK_SPACING)).toBe(0);
      expect(Math.abs(p.tickUpper % DEFAULT_TICK_SPACING)).toBe(0);
    }
  });

  it("fails closed on an unusable price rather than defaulting", () => {
    // Silently falling back to the default tick is exactly how the $0.000013
    // launch happened. A missing price must stop the launch.
    expect(() =>
      repriceForNumeraire({ ethPerNumeraireUnit: 0, positions: PROJECT }),
    ).toThrow();
  });
});
