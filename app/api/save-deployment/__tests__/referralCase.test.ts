/**
 * Referral codes must resolve case-insensitively on the path that PERSISTS them.
 *
 * THE BUG THIS EXISTS TO FIX
 * --------------------------
 * Codes are stored lower-cased (`/api/referral/create` normalises before insert)
 * and `/api/referral/lookup` normalises before querying. `/api/save-deployment`
 * did not — it queried `eq(referralCodes.code, body.referralCode)` with whatever
 * casing the client sent. Creation accepts `[a-zA-Z0-9]{3,20}`, so a code can be
 * typed, retyped, autocapitalised or shared in mixed case.
 *
 * The result was a silent, one-sided failure:
 *
 *   1. lookup normalises  -> finds the code -> referrerWallet resolves
 *   2. the create form CONFIRMS it: Platform renders 45%, a "Referrer 5%" row
 *      appears (CreateSection.tsx:3321)
 *   3. the client builds on-chain recipients INCLUDING the referrer at 500 bps
 *   4. save-deployment queries the raw mixed-case string -> no row -> logs
 *      "Invalid referral code. Ignoring." -> persists referrerWallet = null
 *
 * So the referrer holds a real on-chain 500 bps position while
 * `deployed_tokens.referrer_wallet` is null — and `/api/referral/earnings`
 * reads exactly that column. Their earnings page shows nothing. On-chain state
 * and the accounting DB disagree, marked only by a console.warn.
 *
 * These tests pin the resolution, not the logging.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockVerifyPrivyToken = vi.fn();
vi.mock("@/lib/auth/verifyPrivyToken", () => ({
  verifyPrivyToken: (...args: any[]) => mockVerifyPrivyToken(...args),
}));

const mockVerifyClankerRecipients = vi.fn();
const mockReadStartingMarketCapEth = vi.fn();
vi.mock("@/lib/server/verifyClankerRecipients", () => ({
  verifyClankerRecipients: (...args: any[]) => mockVerifyClankerRecipients(...args),
  readStartingMarketCapEth: (...args: any[]) => mockReadStartingMarketCapEth(...args),
}));

const mockVerifyDeployerOwnership = vi.fn();
vi.mock("@/lib/server/verifyDeployerOwnership", () => ({
  verifyDeployerOwnership: (...args: any[]) => mockVerifyDeployerOwnership(...args),
}));

/* Table-aware db mock. The real handler selects from `users`, `deployedTokens`
   and `referralCodes` through the same chain, so a table-blind mock cannot tell
   which query is which — and a test that depends on call ORDER would pass for
   the wrong reason. Distinguish by the object identity of the mocked table. */
const TBL = { deployedTokens: {}, users: {}, referralCodes: {} };
vi.mock("@/db/schema", () => TBL);

const selectResultFor = vi.fn();
const capturedEq: unknown[] = [];
const mockDbInsert = vi.fn();

vi.mock("drizzle-orm", async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return {
    ...actual,
    eq: (col: unknown, val: unknown) => {
      capturedEq.push(val);
      return { col, val };
    },
  };
});

/* `where` is threaded through to the result function on purpose. A mock that
   returns the referral row regardless of what the query filtered on cannot model
   Postgres's case sensitivity, so the behavioural assertions below would pass
   even with the bug present. The predicate has to matter. */
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: (table: unknown) => ({
        where: (predicate: any) => ({
          limit: () => Promise.resolve(selectResultFor(table, predicate?.val)),
        }),
      }),
    }),
    insert: () => ({
      values: (...args: any[]) => {
        mockDbInsert(...args);
        return { returning: () => Promise.resolve([{ id: "test-user" }]) };
      },
    }),
    update: () => ({ set: () => ({ where: () => Promise.resolve(undefined) }) }),
  },
}));

vi.mock("@sentry/nextjs", () => ({
  setContext: vi.fn(), captureMessage: vi.fn(), captureException: vi.fn(),
}));
vi.mock("@/lib/contracts/dopplerContracts", () => ({
  DOPPLER_CONTRACTS: { MINI: "0x0000000000000000000000000000000000000000" },
}));

const CREATOR = "0x" + "c".repeat(40);
const REFERRER = "0x" + "d".repeat(40);
const STORED_CODE = "mycode";          // codes are stored lower-cased

function makeRequest(body: any) {
  return new Request("http://localhost:3000/api/save-deployment", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer valid" },
    body: JSON.stringify(body),
  });
}

const validBody = {
  tokenAddress: "0x" + "a".repeat(40),
  txHash: "0x" + "b".repeat(64),
  name: "Test Token",
  symbol: "TEST",
  userWalletAddress: CREATOR,
  deployerAddress: CREATOR,
  protocol: "clanker",
  chainId: 8453,
};

function insertedTokenRow() {
  return mockDbInsert.mock.calls
    .map(([v]) => v)
    .find((v) => v && typeof v === "object" && "tokenAddress" in v);
}

async function post(body: any) {
  const { POST } = await import("../route");
  return POST(makeRequest(body) as any);
}

describe("/api/save-deployment — referral code case handling", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    capturedEq.length = 0;
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:creator",
      walletAddress: CREATOR,
      linkedWalletAddresses: [CREATOR],
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: true });
    mockVerifyClankerRecipients.mockResolvedValue({
      verified: true,
      protocol: "clanker",
      poolHook: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc",
      poolId: "0x" + "e".repeat(64),
    });
    mockReadStartingMarketCapEth.mockResolvedValue(null);
    // users -> existing user; referralCodes -> the stored lower-case row;
    // deployedTokens -> no duplicate.
    // Case-SENSITIVE, like the real column: the row comes back only on an exact
    // match against the stored lower-case code.
    selectResultFor.mockImplementation((table: unknown, queried: unknown) => {
      if (table === TBL.referralCodes) {
        return queried === STORED_CODE ? [{ code: STORED_CODE, walletAddress: REFERRER }] : [];
      }
      if (table === TBL.users) return [{ id: "test-user", walletAddress: CREATOR }];
      return [];
    });
  });

  /** The regression: the referral must survive a mixed-case link. */
  it("credits the referrer when the code arrives in mixed case", async () => {
    await post({ ...validBody, referralCode: "MyCode" });
    expect(insertedTokenRow()?.referrerWallet).toBe(REFERRER);
  });

  it("credits the referrer when the code arrives upper-cased", async () => {
    await post({ ...validBody, referralCode: "MYCODE" });
    expect(insertedTokenRow()?.referrerWallet).toBe(REFERRER);
  });

  it("still credits the referrer for an already-lower-case code", async () => {
    await post({ ...validBody, referralCode: STORED_CODE });
    expect(insertedTokenRow()?.referrerWallet).toBe(REFERRER);
  });

  /**
   * Pins the mechanism, not just the outcome: the value handed to the DB must
   * already be normalised, so this cannot pass by the query happening to be
   * case-insensitive in one engine and not another.
   */
  it("queries the referral table with a lower-cased code", async () => {
    await post({ ...validBody, referralCode: "MyCode" });
    expect(capturedEq).toContain(STORED_CODE);
    expect(capturedEq).not.toContain("MyCode");
  });

  /** Normalisation must not weaken the self-referral block. */
  it("still blocks self-referral when the code is mixed case", async () => {
    selectResultFor.mockImplementation((table: unknown, queried: unknown) => {
      if (table === TBL.referralCodes) {
        return queried === STORED_CODE ? [{ code: STORED_CODE, walletAddress: CREATOR }] : [];
      }
      if (table === TBL.users) return [{ id: "test-user", walletAddress: CREATOR }];
      return [];
    });
    await post({ ...validBody, referralCode: "MyCode" });
    expect(insertedTokenRow()?.referrerWallet).toBeNull();
  });

  it("leaves referrerWallet null for a code that genuinely does not exist", async () => {
    selectResultFor.mockImplementation((table: unknown) => {
      if (table === TBL.referralCodes) return [];
      if (table === TBL.users) return [{ id: "test-user", walletAddress: CREATOR }];
      return [];
    });
    await post({ ...validBody, referralCode: "nosuchcode" });
    expect(insertedTokenRow()?.referrerWallet).toBeNull();
  });
});
