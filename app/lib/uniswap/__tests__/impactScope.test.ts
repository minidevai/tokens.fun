import { describe, it, expect } from "vitest";
import { exceedsPriceImpactLimit } from "../routePlan";
import { priceImpactNotice } from "../priceImpactNotice";

/**
 * `priceImpactBps` is total execution shortfall, so it INCLUDES every hop's LP
 * fee. On a Clanker pool that fee is not pool thinness — it is the protocol's
 * deliberate anti-sniper tax: DEFAULT_SNIPER_FEES starts at 80% and decays to a
 * 5% floor over 120s, on every launch, on every chain.
 *
 * Applying a 25% catastrophe stop to that number blocked buying for the first
 * ~120 seconds of every launch — the highest-volume moment — and then showed a
 * permanent "price impact ~5%" banner forever after, mislabelling a protocol fee
 * as a thin market.
 *
 * The stop exists for the extra hop through a thin numeraire bridge. Scope it there.
 */
describe("price-impact protections are scoped to multi-hop routes", () => {
  describe("single hop (every WETH-paired coin — the existing fleet)", () => {
    it("does NOT refuse an 80% anti-sniper fee at launch", () => {
      expect(exceedsPriceImpactLimit(8000, 2500, 1)).toBe(false);
    });

    it("does NOT refuse the decayed 5% floor", () => {
      expect(exceedsPriceImpactLimit(500, 2500, 1)).toBe(false);
    });

    it("shows no banner for the 5% fee floor", () => {
      expect(priceImpactNotice(500, 1)).toBeNull();
    });

    it("shows no banner during the launch window either", () => {
      expect(priceImpactNotice(8000, 1)).toBeNull();
    });
  });

  describe("multi-hop (a bridged numeraire route — what the stop is for)", () => {
    it("refuses above the cap", () => {
      expect(exceedsPriceImpactLimit(2600, 2500, 2)).toBe(true);
    });

    it("allows an ordinary bridged trade", () => {
      expect(exceedsPriceImpactLimit(150, 2500, 2)).toBe(false);
    });

    it("still warns on a material bridged impact", () => {
      expect(priceImpactNotice(1250, 2)?.level).toBe("severe");
    });

    it("still says nothing when the impact is unknown", () => {
      expect(priceImpactNotice(null, 2)).toBeNull();
    });
  });
});
