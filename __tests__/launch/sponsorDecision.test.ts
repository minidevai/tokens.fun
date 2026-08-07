import { describe, it, expect } from "vitest";
import { sponsorDecision } from "@/lib/launch/sponsorEligibility";

// The pure "is this launch eligible for gas sponsorship" decision. Precedence
// matters: a user who has personally used their allowance should be told THAT,
// not a temporary "try later", so per-twitter cap is checked before global cap.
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
  it("is eligible when enabled, twitter passes, under cap, global not reached", () => {
    expect(sponsorDecision(base)).toEqual({ eligible: true, remaining: 2 });
  });

  it("is NOT eligible when the gas wallet is low (routes to a user-signed launch)", () => {
    const out = sponsorDecision({ ...base, gasWalletLow: true });
    expect(out.eligible).toBe(false);
    expect(out.reason).toBe("gas-wallet-low");
  });

  it("kill switch wins over everything", () => {
    const d = sponsorDecision({ ...base, enabled: false });
    expect(d.eligible).toBe(false);
    expect(d.reason).toBe("disabled");
  });

  it("requires a linked twitter", () => {
    const d = sponsorDecision({ ...base, hasTwitter: false });
    expect(d).toMatchObject({ eligible: false, reason: "no-twitter" });
  });

  it("requires the twitter follower/age bar to pass", () => {
    const d = sponsorDecision({ ...base, twitterPasses: false });
    expect(d).toMatchObject({ eligible: false, reason: "twitter-bar" });
  });

  it("denies once the per-twitter cap is used up (at cap)", () => {
    const d = sponsorDecision({ ...base, sponsoredCount: 2 });
    expect(d).toMatchObject({ eligible: false, reason: "per-twitter-cap", remaining: 0 });
  });

  it("denies past the cap and never reports negative remaining", () => {
    const d = sponsorDecision({ ...base, sponsoredCount: 5 });
    expect(d).toMatchObject({ eligible: false, reason: "per-twitter-cap", remaining: 0 });
  });

  it("reports the last free launch as still eligible with remaining 1", () => {
    const d = sponsorDecision({ ...base, sponsoredCount: 1 });
    expect(d).toEqual({ eligible: true, remaining: 1 });
  });

  it("per-twitter cap is checked BEFORE the global cap", () => {
    // Both would deny; the user should hear it's their own allowance, not a
    // transient platform limit.
    const d = sponsorDecision({ ...base, sponsoredCount: 2, globalCapReached: true });
    expect(d.reason).toBe("per-twitter-cap");
  });

  it("falls through to global-cap only when the user is under their own cap", () => {
    const d = sponsorDecision({ ...base, sponsoredCount: 1, globalCapReached: true });
    expect(d).toMatchObject({ eligible: false, reason: "global-cap" });
  });
});
