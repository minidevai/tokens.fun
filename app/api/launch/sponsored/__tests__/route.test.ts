import { describe, it, expect, vi, beforeEach } from "vitest";

const mockVerifyPrivyToken = vi.fn();
vi.mock("@/lib/auth/verifyPrivyToken", () => ({
  verifyPrivyToken: (...a: any[]) => mockVerifyPrivyToken(...a),
}));

const mockCheckEligibility = vi.fn();
vi.mock("@/lib/validation/creatorEligibility", () => ({
  checkCreatorEligibility: (...a: any[]) => mockCheckEligibility(...a),
}));

const mockDeploy = vi.fn();
vi.mock("@/lib/launch/gasWalletDeploy", () => ({
  deployClankerWithGasWallet: (...a: any[]) => mockDeploy(...a),
}));

vi.mock("@/lib/server/verifyClankerRecipients", () => ({
  readClankerPoolId: vi.fn().mockResolvedValue("0x" + "d".repeat(64)),
  readStartingMarketCapEth: vi.fn().mockResolvedValue(null),
}));

// Per-chain gas-wallet gate — default: funded (not low). The gas-wallet-low test
// overrides it. Without this mock the real check reads an RPC and, with no gas key
// in the test env, reports "low" — masking every other gate reason.
const mockIsGasWalletLow = vi.fn(async (..._a: any[]) => false);
vi.mock("@/lib/launch/gasWalletBalance", () => ({
  isGasWalletLow: (...a: any[]) => mockIsGasWalletLow(...a),
}));

// Sequenced DB select results; each select() consumes the next.
let selectResults: any[] = [];
const mockDbInsert = vi.fn();
vi.mock("@/db", () => ({
  db: {
    select: () => {
      const r = selectResults.shift() ?? [];
      const thenable: any = Promise.resolve(r);
      thenable.limit = () => Promise.resolve(r);
      return { from: () => ({ where: () => thenable }) };
    },
    insert: () => ({
      values: (...a: any[]) => {
        mockDbInsert(...a);
        return { returning: () => Promise.resolve([{ id: "u1" }]) };
      },
    }),
  },
}));
vi.mock("@/db/schema", () => ({ deployedTokens: {}, users: {}, referralCodes: {} }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const SESSION_WALLET = "0x" + "a".repeat(40);
const GAS_WALLET = "0x" + "f".repeat(40);
const TWITTER = { subject: "tw-123", username: "alice" };

function makeReq(body: any = {}, auth = "Bearer valid") {
  return new Request("http://localhost/api/launch/sponsored", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: auth },
    body: JSON.stringify({ name: "Test", symbol: "TST", tokenURI: "ipfs://x", chainId: 8453, ...body }),
  }) as any;
}

describe("POST /api/launch/sponsored", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selectResults = [];
    process.env.SPONSORED_LAUNCH_ENABLED = "true";
    process.env.TWITTER_BEARER_TOKEN = "test-token"; // present → the bar is evaluated
    process.env.ADMIN_WALLET_ADDRESS = "0x" + "1".repeat(40);
    process.env.NEXT_PUBLIC_BUYBACK_WALLET = "0x" + "2".repeat(40);
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:1",
      walletAddress: SESSION_WALLET,
      linkedTwitter: TWITTER,
    });
    mockCheckEligibility.mockResolvedValue({ eligible: true, checks: {} });
    mockDeploy.mockResolvedValue({
      tokenAddress: "0x" + "b".repeat(40),
      txHash: "0x" + "c".repeat(64),
      rewardRecipients: [{ recipient: SESSION_WALLET, admin: SESSION_WALLET, bps: 4000 }],
    });
  });

  describe("numeraire allow-list (server-side gate, before anything mints)", () => {
    const MINI = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
    const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"; // real, deliberately not allow-listed

    it("400s a numeraire that is not on the allow-list, and mints NOTHING", async () => {
      const { POST } = await import("../route");
      const res = await POST(makeReq({ numeraire: USDC }));
      expect(res.status).toBe(400);
      // The whole point of gating before the deploy: a post-mint rejection would
      // orphan a live coin with no row pointing at it.
      expect(mockDeploy).not.toHaveBeenCalled();
    });

    it("400s an arbitrary attacker address without minting", async () => {
      const { POST } = await import("../route");
      const res = await POST(makeReq({ numeraire: "0x" + "de".repeat(20) }));
      expect(res.status).toBe(400);
      expect(mockDeploy).not.toHaveBeenCalled();
    });

    it("400s Base MINI when the target chain is Arbitrum (per-chain scoping)", async () => {
      const { POST } = await import("../route");
      const res = await POST(makeReq({ chainId: 42161, numeraire: MINI }));
      expect(res.status).toBe(400);
      expect(mockDeploy).not.toHaveBeenCalled();
    });

    it("forwards an allow-listed NVDA to the deploy", async () => {
      selectResults = [[{ total: 0 }], [{ total: 0 }], []];
      const { POST } = await import("../route");
      await POST(makeReq({ chainId: 4663, numeraire: MINI }));
      expect(mockDeploy).toHaveBeenCalled();
      expect(mockDeploy.mock.calls[0][0]).toMatchObject({ numeraire: MINI });
    });

    it("defaults to WETH when no numeraire is supplied, so existing clients are unchanged", async () => {
      selectResults = [[{ total: 0 }], [{ total: 0 }], []];
      const { POST } = await import("../route");
      await POST(makeReq());
      expect(mockDeploy).toHaveBeenCalled();
      expect(mockDeploy.mock.calls[0][0]).toMatchObject({
        numeraire: "0x4200000000000000000000000000000000000006",
      });
    });
  });

  it("401 without a verified session", async () => {
    mockVerifyPrivyToken.mockResolvedValue(null);
    const { POST } = await import("../route");
    expect((await POST(makeReq())).status).toBe(401);
  });

  it("403 when the session has no connected Twitter", async () => {
    mockVerifyPrivyToken.mockResolvedValue({ privyUserId: "x", walletAddress: SESSION_WALLET, linkedTwitter: undefined });
    selectResults = [[{ total: 0 }]]; // only the global-cap count runs (no twitter → no per-twitter count)
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("no-twitter");
  });

  it("503 gas-wallet-low when the gas wallet can't fund a deploy on the target chain (no mint attempted)", async () => {
    mockIsGasWalletLow.mockResolvedValueOnce(true);
    selectResults = [[{ total: 0 }], [{ total: 0 }]];
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe("gas-wallet-low");
    expect(mockDeploy).not.toHaveBeenCalled();
  });

  it("503 gas-wallet-low when the deploy itself fails on insufficient funds (TOCTOU drain, nothing minted)", async () => {
    // Eligibility passes, but the gas wallet drains before the deploy: the deploy
    // throws insufficient-funds at send time (no token minted). Must surface a
    // typed gas-wallet-low so the client falls back to a user-signed launch.
    selectResults = [[{ total: 0 }], [{ total: 0 }]];
    mockDeploy.mockRejectedValueOnce(new Error("insufficient funds for gas * price + value"));
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe("gas-wallet-low");
  });

  it("403 (fail-closed) when TWITTER_BEARER_TOKEN is unset — the bar can't be evaluated", async () => {
    delete process.env.TWITTER_BEARER_TOKEN;
    selectResults = [[{ total: 0 }], [{ total: 0 }]];
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("twitter-bar");
    expect(mockDeploy).not.toHaveBeenCalled();
  });

  it("403 when the Twitter fails the follower/age bar", async () => {
    mockCheckEligibility.mockResolvedValue({ eligible: false, checks: {} });
    selectResults = [[{ total: 0 }], [{ total: 0 }]];
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("twitter-bar");
  });

  it("403 per-twitter-cap once this Twitter has 2 launches — even from a different wallet", async () => {
    // Different session wallet, SAME twitter → still blocked (per-Twitter, not per-wallet).
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:2",
      walletAddress: "0x" + "9".repeat(40),
      linkedTwitter: TWITTER,
    });
    selectResults = [[{ total: 2 }], [{ total: 0 }]];
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("per-twitter-cap");
    expect(mockDeploy).not.toHaveBeenCalled();
  });

  it("429 when the global daily cap is reached", async () => {
    selectResults = [[{ total: 0 }], [{ total: 100 }]]; // default global cap = 100
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(429);
    expect((await res.json()).reason).toBe("global-cap");
    expect(mockDeploy).not.toHaveBeenCalled();
  });

  it("403 when the feature is disabled", async () => {
    process.env.SPONSORED_LAUNCH_ENABLED = "false";
    selectResults = [[{ total: 0 }], [{ total: 0 }]];
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("disabled");
    expect(mockDeploy).not.toHaveBeenCalled();
  });

  it("on success, deploys for the SESSION wallet and stores it as deployer — never the gas wallet", async () => {
    selectResults = [[{ total: 0 }], [{ total: 0 }], [{ id: "u1" }]]; // per-twitter, global, user lookup
    const { POST } = await import("../route");
    const res = await POST(makeReq());
    expect(res.status).toBe(200);

    // deploy called with the session wallet as creator
    expect(mockDeploy).toHaveBeenCalledTimes(1);
    expect(mockDeploy.mock.calls[0][0].creatorWallet).toBe(SESSION_WALLET.toLowerCase());

    // the persisted token row's deployer = session wallet, NOT the gas wallet
    const tokenRow = mockDbInsert.mock.calls.map(([v]) => v).find((v) => v && "tokenAddress" in v);
    expect(tokenRow).toBeTruthy();
    expect(tokenRow.deployerAddress).toBe(SESSION_WALLET.toLowerCase());
    expect(tokenRow.deployerAddress).not.toBe(GAS_WALLET.toLowerCase());
    expect(tokenRow.creatorTwitterUserId).toBe(TWITTER.subject);
  });

  it("ignores a body-supplied creatorWallet — identity comes from the session", async () => {
    selectResults = [[{ total: 0 }], [{ total: 0 }], [{ id: "u1" }]];
    const { POST } = await import("../route");
    await POST(makeReq({ creatorWallet: GAS_WALLET }));
    expect(mockDeploy.mock.calls[0][0].creatorWallet).toBe(SESSION_WALLET.toLowerCase());
  });
});

/**
 * THE SEAM, not the halves.
 *
 * The referral was resolved in the route and handed to the DEPLOY, so the
 * on-chain 500 bps position was created correctly — but it was never handed to
 * `buildSponsoredTokenRow`, so the persisted row kept `referrer_wallet = null`.
 * `/api/referral/earnings` reads exactly that column, so the referrer would hold
 * a real on-chain position and be shown nothing. That is the same split-brain
 * that #89 fixed on the user-signed path, reintroduced through another door.
 *
 * Unit tests on `buildSponsoredTokenRow` could not catch it: they proved the
 * builder RECORDS the fields, never that the route PASSES them. This file
 * asserts the row that actually gets inserted.
 */
describe("POST /api/launch/sponsored — referral reaches BOTH the split and the row", () => {
  const REFERRER = "0x" + "d".repeat(40);

  // This block sits outside the harness's outer describe, so it needs the same
  // setup — otherwise every request 401s and the assertions never run.
  beforeEach(() => {
    vi.clearAllMocks();
    selectResults = [];
    process.env.SPONSORED_LAUNCH_ENABLED = "true";
    process.env.TWITTER_BEARER_TOKEN = "test-token";
    process.env.ADMIN_WALLET_ADDRESS = "0x" + "1".repeat(40);
    process.env.NEXT_PUBLIC_BUYBACK_WALLET = "0x" + "2".repeat(40);
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:1",
      walletAddress: SESSION_WALLET,
      linkedTwitter: TWITTER,
    });
    mockCheckEligibility.mockResolvedValue({ eligible: true, checks: {} });
    mockDeploy.mockResolvedValue({
      tokenAddress: "0x" + "b".repeat(40),
      txHash: "0x" + "c".repeat(64),
      rewardRecipients: [{ recipient: SESSION_WALLET, admin: SESSION_WALLET, bps: 4000 }],
    });
  });

  function insertedRow() {
    return mockDbInsert.mock.calls.map(([v]: any[]) => v).find((v: any) => v && "tokenAddress" in v);
  }

  it("persists the referral it resolved, not just the on-chain split", async () => {
    // users lookup, caps, then the referral row
    selectResults = [[{ total: 0 }], [{ total: 0 }], [{ id: "u1" }], [{ code: "mycode", walletAddress: REFERRER }]];
    const { POST } = await import("../route");
    const res = await POST(makeReq({ referralCode: "mycode" }));
    expect(res.status).toBe(200);

    // on-chain side
    expect(mockDeploy.mock.calls[0][0].referrerWallet).toBe(REFERRER);
    // accounting side — the half that was missing
    expect(insertedRow()?.referrerWallet).toBe(REFERRER);
    expect(insertedRow()?.referralCode).toBe("mycode");
  });

  it("leaves both null when no code is sent", async () => {
    selectResults = [[{ total: 0 }], [{ total: 0 }], [{ id: "u1" }]];
    const { POST } = await import("../route");
    await POST(makeReq());
    expect(insertedRow()?.referrerWallet).toBeNull();
    expect(insertedRow()?.referralCode).toBeNull();
  });
});
