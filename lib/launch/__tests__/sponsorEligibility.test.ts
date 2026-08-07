import { describe, it, expect } from "vitest";
import { sponsorDecision } from "../sponsorEligibility";

const base = {
  enabled: true,
  hasTwitter: true,
  twitterPasses: true,
  sponsoredCount: 0,
  cap: 2,
  globalCapReached: false,
  gasWalletLow: false,
};

describe("sponsorDecision", () => {
  it("is eligible with remaining when all gates pass and under the cap", () => {
    const out = sponsorDecision(base);
    expect(out.eligible).toBe(true);
    expect(out.remaining).toBe(2);
  });

  it("counts remaining down as sponsored launches are used", () => {
    expect(sponsorDecision({ ...base, sponsoredCount: 1 }).remaining).toBe(1);
  });

  it("is NOT eligible when the feature is disabled", () => {
    const out = sponsorDecision({ ...base, enabled: false });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("disabled");
  });

  it("is NOT eligible when the gas wallet is too low to sponsor (falls back to user-signed, not a hard error)", () => {
    const out = sponsorDecision({ ...base, gasWalletLow: true });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("gas-wallet-low");
  });

  it("is NOT eligible without a connected Twitter", () => {
    const out = sponsorDecision({ ...base, hasTwitter: false });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("no-twitter");
  });

  it("is NOT eligible when the Twitter fails the follower/age bar", () => {
    const out = sponsorDecision({ ...base, twitterPasses: false });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("twitter-bar");
  });

  it("is NOT eligible once this Twitter has used its cap (per-Twitter, not per-wallet)", () => {
    const out = sponsorDecision({ ...base, sponsoredCount: 2 });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("per-twitter-cap");
    expect(out.remaining).toBe(0);
  });

  it("treats an over-count (>cap) as capped, remaining never negative", () => {
    const out = sponsorDecision({ ...base, sponsoredCount: 5 });
    expect(out.eligible).toBe(false);
    expect(out.remaining).toBe(0);
  });

  it("is NOT eligible when the global daily cap is reached (temporary)", () => {
    const out = sponsorDecision({ ...base, globalCapReached: true });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("global-cap");
  });

  it("reports the per-Twitter cap before the global cap when both would block", () => {
    // A user who has personally used their 2 should be told that, not 'try later'.
    const out = sponsorDecision({ ...base, sponsoredCount: 2, globalCapReached: true });
    expect(out.reason).toBe("per-twitter-cap");
  });
});
