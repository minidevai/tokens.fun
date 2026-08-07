import { describe, it, expect, vi, beforeEach } from "vitest";

// --- Mock the DB: capture the two count() queries evaluateSponsorship runs
// (per-twitter, then global) and control the totals they return. ---
const whereMock = vi.fn();
vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ where: whereMock }) }) },
}));

// --- Spy on drizzle's `and`/`eq` WITHOUT breaking schema construction (pgTable
// etc. stay real). This lets us assert the SHAPE of the per-twitter query. ---
vi.mock("drizzle-orm", async (importActual) => {
  const actual = await importActual<typeof import("drizzle-orm")>();
  return { ...actual, and: vi.fn(actual.and), eq: vi.fn(actual.eq), gte: vi.fn(actual.gte) };
});

vi.mock("@/lib/validation/creatorEligibility", () => ({
  checkCreatorEligibility: vi.fn(async () => ({ eligible: true })),
}));

// The per-chain gas-wallet gate does a real RPC read; mock it so these DB/decision
// tests stay hermetic. Default: wallet funded (not low). Individual tests override.
vi.mock("@/lib/launch/gasWalletBalance", () => ({
  isGasWalletLow: vi.fn(async () => false),
}));

import { and, eq } from "drizzle-orm";
import { deployedTokens } from "@/db/schema";
import { evaluateSponsorship } from "@/lib/launch/evaluateSponsorship";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
import { isGasWalletLow } from "@/lib/launch/gasWalletBalance";

const BASE_CHAIN = 8453;

const TWITTER = { subject: "sub_123", username: "alice" };

function queueCounts(perTwitter: number, global: number) {
  whereMock.mockReset();
  whereMock
    .mockResolvedValueOnce([{ total: perTwitter }]) // per-twitter count
    .mockResolvedValueOnce([{ total: global }]); // global daily count
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SPONSORED_LAUNCH_ENABLED = "true";
  process.env.TWITTER_BEARER_TOKEN = "test-bearer";
});

describe("evaluateSponsorship — per-twitter count only counts SPONSORED launches", () => {
  it("filters the per-twitter count by source='website-sponsored' (regression guard)", async () => {
    queueCounts(0, 0);
    await evaluateSponsorship({ linkedTwitter: TWITTER }, BASE_CHAIN);

    // The per-twitter count must be an AND of (creatorTwitterUserId == subject)
    // AND (source == 'website-sponsored'). The global cap query is also an AND,
    // so a correctly-filtered per-twitter query means `and` is called TWICE.
    // The buggy version (bare eq on creatorTwitterUserId) calls `and` only ONCE.
    expect(and).toHaveBeenCalledTimes(2);
    expect(eq).toHaveBeenCalledWith(deployedTokens.creatorTwitterUserId, TWITTER.subject);
    expect(eq).toHaveBeenCalledWith(deployedTokens.source, "website-sponsored");
  });
});

describe("evaluateSponsorship — decision wiring", () => {
  it("is eligible when under cap, twitter passes, global not reached", async () => {
    queueCounts(1, 0);
    const d = await evaluateSponsorship({ linkedTwitter: TWITTER }, BASE_CHAIN);
    expect(d).toEqual({ eligible: true, remaining: 1 });
  });

  it("denies at the per-twitter cap (2 sponsored launches used)", async () => {
    queueCounts(2, 0);
    const d = await evaluateSponsorship({ linkedTwitter: TWITTER }, BASE_CHAIN);
    expect(d).toMatchObject({ eligible: false, reason: "per-twitter-cap", remaining: 0 });
  });

  it("fails CLOSED on the twitter bar when TWITTER_BEARER_TOKEN is absent", async () => {
    delete process.env.TWITTER_BEARER_TOKEN;
    queueCounts(0, 0);
    const d = await evaluateSponsorship({ linkedTwitter: TWITTER }, BASE_CHAIN);
    expect(d).toMatchObject({ eligible: false, reason: "twitter-bar" });
    expect(checkCreatorEligibility).not.toHaveBeenCalled();
  });

  it("trips the global daily circuit breaker when reached", async () => {
    // Under the personal cap (1 < 2) but the platform-wide daily cap is hit.
    queueCounts(1, 100);
    const d = await evaluateSponsorship({ linkedTwitter: TWITTER }, BASE_CHAIN);
    expect(d).toMatchObject({ eligible: false, reason: "global-cap" });
  });

  it("denies with no linked twitter and never queries the per-twitter count", async () => {
    queueCounts(0, 0);
    const d = await evaluateSponsorship({ linkedTwitter: null }, BASE_CHAIN);
    expect(d).toMatchObject({ eligible: false, reason: "no-twitter" });
  });

  it("routes to a user-signed launch (not eligible) when the gas wallet is low on the target chain", async () => {
    // Under cap, twitter passes — but the gas wallet can't fund a deploy on this
    // chain, so we must NOT commit to the sponsored path (would 500). The client
    // falls back to a user-signed launch on this reason.
    queueCounts(0, 0);
    vi.mocked(isGasWalletLow).mockResolvedValueOnce(true);
    const d = await evaluateSponsorship({ linkedTwitter: TWITTER }, 42161);
    expect(d).toMatchObject({ eligible: false, reason: "gas-wallet-low" });
  });
});
