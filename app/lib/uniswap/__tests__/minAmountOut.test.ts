import { describe, it, expect } from "vitest";
import { ethers } from "ethers";
import { computeMinAmountOut } from "../minAmountOut";

/**
 * The slippage floor must be anchored to the number the USER APPROVED, not to a
 * quote the code fetched for itself moments before signing.
 *
 * `executeBaseSwap` re-quoted internally and derived the floor from that fresh
 * quote, so the user's approval was never enforced: the price could move any
 * distance between what the UI displayed and what got signed, and the swap still
 * filled. It did not revert — it filled worse. On the MINI bridge hop that was
 * measured at -4.4% at 1 ETH, -19.5% at 5, -48.1% at 20.
 */

const wei = (n: string) => ethers.BigNumber.from(n);
const ONE = "1000000000000000000";

describe("computeMinAmountOut", () => {
  describe("anchoring to the user-approved amount", () => {
    it("uses the approved amount as the basis, not the fresh quote", () => {
      // User approved 100. Price then fell; the fresh quote is only 50.
      // The floor must stay anchored near 100 so the swap REVERTS.
      const min = computeMinAmountOut({
        freshQuoteRaw: wei("50"),
        userApprovedRaw: "100",
        slippageBps: 200,
      });
      expect(min.toString()).toBe("98"); // 100 * 0.98 — not 49
    });

    it("makes an adverse move revert instead of filling worse", () => {
      const min = computeMinAmountOut({
        freshQuoteRaw: wei("50"),
        userApprovedRaw: "100",
        slippageBps: 200,
      });
      // The pool can only deliver the fresh quote; the floor exceeds it → revert.
      expect(min.gt(wei("50"))).toBe(true);
    });

    it("still lets a FAVOURABLE move through", () => {
      // Price improved: fresh 150 vs approved 100. Floor stays at approved-minus-
      // tolerance, so the tx succeeds and the user simply receives more.
      const min = computeMinAmountOut({
        freshQuoteRaw: wei("150"),
        userApprovedRaw: "100",
        slippageBps: 200,
      });
      expect(min.toString()).toBe("98");
      expect(min.lt(wei("150"))).toBe(true);
    });

    it("tolerates a move within the slippage band", () => {
      // Approved 100, fresh 99 — inside a 2% band, so it fills.
      const min = computeMinAmountOut({
        freshQuoteRaw: wei("99"),
        userApprovedRaw: "100",
        slippageBps: 200,
      });
      expect(min.lte(wei("99"))).toBe(true);
    });
  });

  describe("falls back to the fresh quote only when nothing was approved", () => {
    // Backwards compatibility: existing callers that pass nothing keep today's
    // behaviour rather than breaking. This path is the unsafe one by definition.
    it("uses the fresh quote when userApprovedRaw is omitted", () => {
      expect(
        computeMinAmountOut({ freshQuoteRaw: wei("100"), slippageBps: 200 }).toString(),
      ).toBe("98");
    });

    it.each([null, undefined, "", "0", "not-a-number", "-5"])(
      "falls back for unusable approved value %s",
      (bad) => {
        const min = computeMinAmountOut({
          freshQuoteRaw: wei("100"),
          userApprovedRaw: bad as string,
          slippageBps: 200,
        });
        expect(min.toString()).toBe("98");
      },
    );
  });

  describe("slippage band arithmetic", () => {
    it.each([
      [0, ONE],
      [200, "980000000000000000"],
      [1000, "900000000000000000"],
      [2500, "750000000000000000"],
    ])("applies %i bps", (bps, expected) => {
      expect(
        computeMinAmountOut({
          freshQuoteRaw: wei(ONE),
          userApprovedRaw: ONE,
          slippageBps: bps as number,
        }).toString(),
      ).toBe(expected);
    });

    it("never returns a negative floor", () => {
      const min = computeMinAmountOut({
        freshQuoteRaw: wei(ONE),
        userApprovedRaw: ONE,
        slippageBps: 10000,
      });
      expect(min.gte(0)).toBe(true);
    });

    it("rejects a slippage band outside 0..10000 rather than inverting the floor", () => {
      expect(() =>
        computeMinAmountOut({ freshQuoteRaw: wei(ONE), userApprovedRaw: ONE, slippageBps: 10001 }),
      ).toThrow();
      expect(() =>
        computeMinAmountOut({ freshQuoteRaw: wei(ONE), userApprovedRaw: ONE, slippageBps: -1 }),
      ).toThrow();
    });
  });

  describe("large realistic values", () => {
    it("handles 18-decimal magnitudes without precision loss", () => {
      // 740,047,015 MINI — the measured output for 0.531 WETH.
      const approved = "740047014599010919675636602";
      const min = computeMinAmountOut({
        freshQuoteRaw: wei("1"),
        userApprovedRaw: approved,
        slippageBps: 1000,
      });
      expect(min.toString()).toBe("666042313139109827708072941");
    });
  });
});
