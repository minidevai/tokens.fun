/**
 * Server-authoritative sponsorship evaluation, shared by the eligibility endpoint
 * (UX: which launch flow) and the sponsored deploy endpoint (enforcement). Identity
 * is taken from the verified Privy session only. Sybil resistance is Twitter-based:
 * count launches PER TWITTER, gate on a connected Twitter passing the follower/age
 * bar, plus a global daily circuit breaker and a kill switch.
 */
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { and, count, eq, gte } from "drizzle-orm";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
import { sponsorDecision, type SponsorDecision } from "@/lib/launch/sponsorEligibility";
import { isGasWalletLow } from "@/lib/launch/gasWalletBalance";

/** Parse a positive-integer cap from env, falling back to `def` on missing/garbage.
 *  A NaN cap would silently disable the limit (NaN comparisons are always false). */
function safeCap(raw: string | undefined, def: number): number {
  const n = parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : def;
}
export const SPONSOR_CAP_PER_TWITTER = safeCap(process.env.SPONSORED_LAUNCH_CAP_PER_TWITTER, 2);
export const SPONSOR_GLOBAL_DAILY_CAP = safeCap(process.env.SPONSORED_LAUNCH_DAILY_CAP, 100);

export interface SponsorSession {
  linkedTwitter?: { subject: string; username: string } | null;
}

export async function evaluateSponsorship(
  session: SponsorSession | null,
  // The chain the launch targets. The gas wallet is funded per-chain, so whether
  // we can sponsor depends on WHICH chain — an empty gas wallet on one chain must
  // not sponsor there even if it's funded elsewhere.
  chainId: number,
): Promise<SponsorDecision> {
  const enabled = process.env.SPONSORED_LAUNCH_ENABLED === "true";
  const twitter = session?.linkedTwitter ?? null;
  const hasTwitter = !!twitter;

  // Can the gas wallet actually pay for the deploy on this chain? If not (empty,
  // or the balance can't be read), we route the user to a self-signed launch
  // instead of a sponsored deploy that would revert out-of-gas and 500. Skip the
  // RPC read entirely when the feature is off — no point checking a balance we
  // won't use. Fails safe (low) on any read error.
  const gasWalletLow = enabled ? await isGasWalletLow(chainId) : true;

  // The Twitter bar is the sybil gate for gas spend, so it must fail CLOSED: if we
  // cannot actually evaluate it (no TWITTER_BEARER_TOKEN), deny sponsorship rather
  // than let any burner Twitter through. checkCreatorEligibility itself still fails
  // open on transient Twitter-API errors (429/timeout) — that residual is called
  // out in the design doc as a pre-enable hardening item.
  let twitterPasses = false;
  if (hasTwitter) {
    if (!process.env.TWITTER_BEARER_TOKEN) {
      twitterPasses = false;
    } else {
      const elig = await checkCreatorEligibility({ twitter: { subject: twitter!.subject } });
      twitterPasses = elig.eligible;
    }
  }

  // Count SPONSORED launches for this TWITTER (per-person free-launch cap, not
  // per-wallet). The `source` filter is load-bearing: regular self-paid launches
  // ALSO stamp creatorTwitterUserId (save-deployment/route.ts), so without it a
  // user's paid launches would eat their free allowance and someone who launched
  // a couple coins normally could never use a sponsored one. Mirror the global
  // cap query, which filters on source the same way.
  let sponsoredCount = 0;
  if (hasTwitter) {
    const rows = await db
      .select({ total: count() })
      .from(deployedTokens)
      .where(
        and(
          eq(deployedTokens.creatorTwitterUserId, twitter!.subject),
          eq(deployedTokens.source, "website-sponsored"),
        ),
      );
    sponsoredCount = rows[0]?.total ?? 0;
  }

  // Global daily circuit breaker across all sponsored launches.
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const globalRows = await db
    .select({ total: count() })
    .from(deployedTokens)
    .where(
      and(
        eq(deployedTokens.source, "website-sponsored"),
        gte(deployedTokens.createdAt, startOfDay),
      ),
    );
  const globalCapReached = (globalRows[0]?.total ?? 0) >= SPONSOR_GLOBAL_DAILY_CAP;

  return sponsorDecision({
    enabled,
    hasTwitter,
    twitterPasses,
    sponsoredCount,
    cap: SPONSOR_CAP_PER_TWITTER,
    globalCapReached,
    gasWalletLow,
  });
}
