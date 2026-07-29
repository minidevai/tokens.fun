/**
 * Pure decision for whether a launch qualifies for gas sponsorship.
 *
 * Sybil resistance is Twitter-based: the scarce resource is a verified Twitter
 * account (a free wallet cannot farm it), so the cap is counted PER TWITTER, and
 * a connected Twitter passing the follower/age bar is required. A global daily cap
 * is a circuit breaker against runaway spend. All inputs are computed server-side
 * from the verified Privy session + the DB — never from the client.
 */
export interface SponsorInputs {
  /** Master kill switch (SPONSORED_LAUNCH_ENABLED). */
  enabled: boolean;
  /** The verified Privy session has a linked Twitter. */
  hasTwitter: boolean;
  /** That Twitter passes the follower/age bar (checkTwitter). */
  twitterPasses: boolean;
  /** How many sponsored launches this Twitter has already used (both chains). */
  sponsoredCount: number;
  /** Max sponsored launches per Twitter (default 2). */
  cap: number;
  /** The platform-wide daily sponsorship cap is reached. */
  globalCapReached: boolean;
}

export type SponsorReason =
  | "disabled"
  | "no-twitter"
  | "twitter-bar"
  | "per-twitter-cap"
  | "global-cap";

export interface SponsorDecision {
  eligible: boolean;
  reason?: SponsorReason;
  /** Sponsored launches left for this Twitter (never negative). */
  remaining: number;
}

export function sponsorDecision(input: SponsorInputs): SponsorDecision {
  const remaining = Math.max(0, input.cap - input.sponsoredCount);

  if (!input.enabled) return { eligible: false, reason: "disabled", remaining };
  if (!input.hasTwitter) return { eligible: false, reason: "no-twitter", remaining };
  if (!input.twitterPasses) return { eligible: false, reason: "twitter-bar", remaining };
  // Per-Twitter cap is checked before the global cap: a user who has personally
  // used their allowance should be told that, not a temporary "try later".
  if (input.sponsoredCount >= input.cap) {
    return { eligible: false, reason: "per-twitter-cap", remaining };
  }
  if (input.globalCapReached) return { eligible: false, reason: "global-cap", remaining };

  return { eligible: true, remaining };
}
