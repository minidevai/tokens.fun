import { describe, it, expect } from "vitest";
import { priceImpactNotice, MAX_PRICE_IMPACT_BPS } from "../priceImpactNotice";

/**
 * `priceImpactBps` was computed by the router and consumed by nothing: the design
 * assumed the UI would warn, and that half was never built. Between the ~200 bps
 * route-fee floor and the 2500 bps hard refusal, a buyer routing through a thin
 * numeraire got no signal at all — ~1250 bps at $5K on the MINI bridge hop.
 */
describe("priceImpactNotice", () => {
  it("says nothing when the impact is unknown", () => {
    // The manual fallback quote legitimately reports null. Inventing a number
    // here would be worse than silence.
    expect(priceImpactNotice(null)).toBeNull();
  });

  it("says nothing for an ordinary trade", () => {
    expect(priceImpactNotice(0)).toBeNull();
    expect(priceImpactNotice(120)).toBeNull();
  });

  it("warns once the impact is material", () => {
    const n = priceImpactNotice(300);
    expect(n?.level).toBe("warn");
    expect(n?.text).toContain("3.00%");
  });

  it("escalates to severe on a double-digit loss", () => {
    const n = priceImpactNotice(1250); // measured: ~$5K through MINI
    expect(n?.level).toBe("severe");
    expect(n?.text).toContain("12.50%");
  });

  it("tells the user the trade will be refused once past the cap", () => {
    const n = priceImpactNotice(MAX_PRICE_IMPACT_BPS + 1);
    expect(n?.level).toBe("blocked");
    expect(n?.text).toMatch(/refus|blocked|too high/i);
  });

  it("treats anything above the cap as blocked too", () => {
    expect(priceImpactNotice(9000)?.level).toBe("blocked");
  });

  describe("boundaries", () => {
    it.each([
      [299, null],
      [300, "warn"],
      [999, "warn"],
      [1000, "severe"],
      [MAX_PRICE_IMPACT_BPS - 1, "severe"],
      // Exactly the cap still EXECUTES (routePlan refuses on `>`), so the notice
      // must not claim it is blocked — told-blocked-then-succeeds is still a lie.
      [MAX_PRICE_IMPACT_BPS, "severe"],
      [MAX_PRICE_IMPACT_BPS + 1, "blocked"],
    ])("%i bps => %s", (bps, level) => {
      expect(priceImpactNotice(bps as number)?.level ?? null).toBe(level);
    });
  });

  it("always states the number, never just an adjective", () => {
    // A vague "high impact" gives the user nothing to decide with.
    for (const bps of [300, 1000, 2500, 4800]) {
      expect(priceImpactNotice(bps)!.text).toMatch(/\d+\.\d{2}%/);
    }
  });

  it("ignores nonsensical negative impact rather than warning on it", () => {
    expect(priceImpactNotice(-5)).toBeNull();
  });
});
