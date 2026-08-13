import { describe, it, expect } from "vitest";
import { ethers } from "ethers";
import { feeAdjustedMidOut, lpFeeFromSlot0 } from "../feeAdjustedImpact";
import { priceImpactBps } from "../routePlan";

/**
 * Price impact must measure SLIPPAGE, not the LP fee.
 *
 * `midPriceOut` is fee-free (spot price x amount) while the Quoter's output is
 * fee-inclusive, so `priceImpactBps(mid, quoted)` charged the entire fee to
 * "impact". On a fresh Clanker launch the anti-sniper fee starts at 80% and
 * decays to 5% over 120s, so a brand-new coin reported a huge impact and
 * `exceedsPriceImpactLimit` REFUSED the trade.
 *
 * Measured on a real launch ($TEST, COIN-paired, Robinhood): the UI reported
 * 43.22% impact and refused, while the true slippage at that size was 0.02% —
 * quoting 0.0003 ETH and 1e-9 ETH gave 9,593,699,630 vs 9,595,327,992 TEST per
 * ETH. The 43% was ~38% sniper fee + 5% bridge fee.
 */
const wad = (n: string) => ethers.utils.parseUnits(n, 18);
const PCT = (p: number) => Math.round(p * 10_000); // v4 fee units: 1e6 == 100%

describe("feeAdjustedMidOut", () => {
  it("returns the mid unchanged when there are no fees", () => {
    expect(feeAdjustedMidOut(wad("100"), []).toString()).toBe(wad("100").toString());
  });

  it("discounts a single hop's fee", () => {
    // 5% fee -> a perfectly liquid pool returns 95 for a mid of 100.
    expect(feeAdjustedMidOut(wad("100"), [PCT(5)]).toString()).toBe(wad("95").toString());
  });

  it("compounds fees across hops rather than adding them", () => {
    // 38% then 5%: 100 * 0.62 * 0.95 = 58.9, not 100 - 43 = 57.
    expect(feeAdjustedMidOut(wad("100"), [PCT(38), PCT(5)]).toString()).toBe(wad("58.9").toString());
  });

  describe("the false refusal this exists to stop", () => {
    it("reports ~0 impact for a fee-only difference on a fresh launch", () => {
      const mid = wad("100");
      // Zero slippage: the quote is exactly mid minus both fees.
      const quoted = feeAdjustedMidOut(mid, [PCT(38), PCT(5)]);
      expect(priceImpactBps(mid, quoted)).toBeGreaterThan(4000); // the old, wrong number
      expect(priceImpactBps(feeAdjustedMidOut(mid, [PCT(38), PCT(5)]), quoted)).toBe(0);
    });

    it("still reports REAL slippage once fees are accounted for", () => {
      const mid = wad("100");
      const afterFees = feeAdjustedMidOut(mid, [PCT(5)]);
      // 10% worse than the fee-adjusted mid is genuine impact and must survive.
      const quoted = afterFees.mul(90).div(100);
      expect(priceImpactBps(afterFees, quoted)).toBe(1000);
    });
  });

  it("ignores a fee at or above 100% instead of producing a zero mid", () => {
    // A malformed/dynamic-flag fee must not silently make impact unmeasurable.
    expect(feeAdjustedMidOut(wad("100"), [1_000_000]).toString()).toBe(wad("100").toString());
    expect(feeAdjustedMidOut(wad("100"), [0x800000]).toString()).toBe(wad("100").toString());
  });

  it("ignores negative or non-finite fees", () => {
    expect(feeAdjustedMidOut(wad("100"), [-5, NaN]).toString()).toBe(wad("100").toString());
  });
});

describe("lpFeeFromSlot0", () => {
  it("reads the live lpFee out of a packed slot0 word", () => {
    // slot0 packs, from the top: 6 unused hex, lpFee(6), protocolFee(6),
    // tick(6), then sqrtPriceX96(40). $TEST read 50208 (5.02%) on-chain.
    const packed = "0x" + "000000" + "00c420" + "000000" + "0fcd07" + "1".repeat(40);
    expect(lpFeeFromSlot0(packed)).toBe(50208);
    // and 1% for a settled pool
    expect(lpFeeFromSlot0("0x" + "000000" + "002710" + "000000" + "0fcd07" + "1".repeat(40))).toBe(10000);
  });

  it("returns null for a zero or malformed word rather than guessing 0% fee", () => {
    // 0 would read as "no fee", understating the mid and inventing impact.
    expect(lpFeeFromSlot0("0x" + "0".repeat(64))).toBeNull();
    expect(lpFeeFromSlot0("0xdeadbeef")).toBeNull();
    expect(lpFeeFromSlot0(null)).toBeNull();
  });
});

import { routeLpFees } from "../feeAdjustedImpact";

describe("routeLpFees", () => {
  const hop = (poolId: string) => ({ poolId }) as never;

  it("returns each hop's live fee, in route order", () => {
    expect(routeLpFees([hop("0xa"), hop("0xb")], { "0xa": 50208, "0xb": 50000 })).toEqual([
      50208, 50000,
    ]);
  });

  it("returns null when ANY hop's fee is unknown", () => {
    // Treating a missing fee as 0% would understate the mid and re-invent the
    // very impact this removes — and `exceedsPriceImpactLimit(null)` is false,
    // so null degrades to "no refusal" rather than a wrong refusal.
    expect(routeLpFees([hop("0xa"), hop("0xb")], { "0xa": 50208 })).toBeNull();
    expect(routeLpFees([hop("0xa")], {})).toBeNull();
  });

  it("is case-insensitive about pool ids", () => {
    expect(routeLpFees([hop("0xAB")], { "0xab": 3000 })).toEqual([3000]);
  });

  it("returns an empty list for an empty route, not null", () => {
    expect(routeLpFees([], {})).toEqual([]);
  });
});
