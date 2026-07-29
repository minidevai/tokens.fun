import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock verifyPrivyToken
const mockVerifyPrivyToken = vi.fn();
vi.mock("@/lib/auth/verifyPrivyToken", () => ({
  verifyPrivyToken: (...args: any[]) => mockVerifyPrivyToken(...args),
}));

// Mock on-chain verification
const mockVerifyClankerRecipients = vi.fn();
vi.mock("@/lib/server/verifyClankerRecipients", () => ({
  verifyClankerRecipients: (...args: any[]) => mockVerifyClankerRecipients(...args),
}));

const mockVerifyOnChain = vi.fn();
vi.mock("@/lib/auth/verifyOnChain", () => ({
  verifyDeploymentOnChain: (...args: any[]) => mockVerifyOnChain(...args),
}));

// Mock deployer-ownership verification (reads the deploy tx receipt on-chain).
const mockVerifyDeployerOwnership = vi.fn();
vi.mock("@/lib/server/verifyDeployerOwnership", () => ({
  verifyDeployerOwnership: (...args: any[]) => mockVerifyDeployerOwnership(...args),
}));

// Mock DB
const mockDbSelect = vi.fn();
const mockDbInsert = vi.fn();
const mockDbUpdate = vi.fn();

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockDbSelect(),
        }),
      }),
    }),
    insert: () => ({
      values: (...args: any[]) => {
        mockDbInsert(...args);
        return { returning: () => Promise.resolve([{ id: "test-user" }]) };
      },
    }),
    update: () => ({
      set: () => ({
        where: () => mockDbUpdate(),
      }),
    }),
  },
}));

vi.mock("@/db/schema", () => ({
  deployedTokens: {},
  users: {},
}));

vi.mock("@sentry/nextjs", () => ({
  setContext: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock("@/lib/contracts/dopplerContracts", () => ({
  DOPPLER_CONTRACTS: { MINI: "0x0000000000000000000000000000000000000000" },
}));

function makeRequest(body: any, authHeader?: string) {
  return new Request("http://localhost:3000/api/save-deployment", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { Authorization: authHeader } : {}),
    },
    body: JSON.stringify(body),
  });
}

const validBody = {
  tokenAddress: "0x" + "a".repeat(40),
  txHash: "0x" + "b".repeat(64),
  name: "Test Token",
  symbol: "TEST",
  userWalletAddress: "0x" + "c".repeat(40),
  deployerAddress: "0x" + "c".repeat(40),
  tokenAdmin: "0x" + "c".repeat(40),
};

describe("POST /api/save-deployment", () => {
  const PLATFORM_WALLET = "0xc8A889577446153e28D42254B75238Ae31EC7D57".toLowerCase();
  const BUYBACK_WALLET = "0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1".toLowerCase();

  const validOnChainData = {
    tokenAddress: "0x" + "a".repeat(40),
    tokenAdmin: "0x" + "c".repeat(40),
    msgSender: "0x" + "c".repeat(40),
    tokenName: "Test Token",
    tokenSymbol: "TEST",
    tokenImage: "https://example.com/image.png",
    poolHook: "0x7debe6943acefe85c4ee81aadd736466e07528cc",
    poolId: "0x" + "f".repeat(64),
    pairedToken: "0x4200000000000000000000000000000000000006",
    locker: "0x9e922a1fd4bcf296d96e891da6714a0286a316f9",
    mevModule: "0x72d44705acad6e449d55a00b0653948ccd0d721b",
    rewardRecipients: [("0x" + "c".repeat(40)).toLowerCase(), BUYBACK_WALLET, PLATFORM_WALLET],
    rewardBps: [4000, 1000, 5000],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDbSelect.mockResolvedValue([]);
    mockVerifyOnChain.mockResolvedValue(validOnChainData);
    // Default: the caller is the on-chain deployer of the token.
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: true });
    // Default: Clanker on-chain recipient check passes.
    mockVerifyClankerRecipients.mockResolvedValue({
      verified: true,
      protocol: "clanker",
      poolHook: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc",
    });
  });

  it("rejects requests without auth header — 401", async () => {
    mockVerifyPrivyToken.mockResolvedValue(null);
    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody) as any);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toContain("Authentication required");
  });

  it("rejects requests with invalid JWT — 401", async () => {
    mockVerifyPrivyToken.mockResolvedValue(null);
    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer invalid-token") as any);
    expect(res.status).toBe(401);
  });

  it("allows wallet-only creators (no social) past auth — social gate removed", async () => {
    // The hard "verified Twitter/Farcaster required" gate was removed. A
    // wallet-only creator must NOT be blocked with a 401/403 at the auth/social
    // stage; sybil protection now rests on eligibility (on-chain tx) + daily limit.
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user1",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user1" }]);
    mockDbUpdate.mockResolvedValue(undefined);
    mockDbInsert.mockReturnValue(undefined);

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it("is idempotent — a re-save of the same token by the same deployer returns success without re-inserting", async () => {
    // Simulates a client retry after a transient save failure: the coin was
    // already saved on the first attempt. The route must short-circuit to success
    // (so the retry resolves) WITHOUT inserting a duplicate or re-counting the
    // daily limit / re-running verification.
    const wallet = "0x" + "c".repeat(40);
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:dup",
      walletAddress: wallet,
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    // First select() is the idempotency lookup — return an existing row owned by
    // this same deployer.
    mockDbSelect.mockResolvedValueOnce([{ deployerAddress: wallet }]);

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDbInsert).not.toHaveBeenCalled();
  });

  it("is idempotent when the existing row's deployer is a NON-primary linked wallet of the caller", async () => {
    // First save stored a non-primary linked wallet as the deployer. On retry, the
    // same Privy user must still short-circuit to success (not fall into the daily
    // limit / unique-insert failure) because that wallet is in their linked set.
    const primary = "0x" + "c".repeat(40);
    const secondary = "0x" + "d".repeat(40);
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:multi",
      walletAddress: primary,
      linkedWalletAddresses: [primary, secondary],
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    // Idempotency lookup returns a row deployed by the secondary linked wallet.
    mockDbSelect.mockResolvedValueOnce([{ deployerAddress: secondary }]);

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    const insertedToken = mockDbInsert.mock.calls.some(
      ([v]) => v && typeof v === "object" && "tokenAddress" in v,
    );
    expect(insertedToken).toBe(false);
  });

  it("persists the MATCHED on-chain signer (not the Privy primary) as deployer/admin", async () => {
    // The core of the change: a non-primary linked wallet signed the deploy, so the
    // real on-chain deployer/admin is that signer — it must be what we store.
    const primary = "0x" + "c".repeat(40);
    const secondary = "0x" + "d".repeat(40);
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:signer",
      walletAddress: primary,
      linkedWalletAddresses: [primary, secondary],
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: true, signer: secondary });

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);
    expect(res.status).not.toBe(403);

    const tokenInsert = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenInsert).toBeTruthy();
    expect(tokenInsert.deployerAddress).toBe(secondary);
    expect(tokenInsert.tokenAdmin).toBe(secondary);
    expect(tokenInsert.originalAdmin).toBe(secondary);
  });

  it("does NOT short-circuit idempotency for a token owned by a DIFFERENT user", async () => {
    // Security-critical: an existing row whose deployer is NOT one of the caller's
    // linked wallets must fall through to ownership verification, never return a
    // false idempotent success.
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:other",
      walletAddress: "0x" + "c".repeat(40),
      linkedWalletAddresses: ["0x" + "c".repeat(40)],
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    // Existing row deployed by a stranger (not in the caller's linked set).
    mockDbSelect.mockResolvedValueOnce([{ deployerAddress: "0x" + "f".repeat(40) }]);
    // Ownership then fails (caller didn't deploy it) → must be 403, not idempotent 200.
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: false, retryable: false });

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);
    expect(res.status).toBe(403);
  });

  it("rejects a wallet that did NOT deploy the token — 403 (orphan-claim guard)", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:stranger",
      walletAddress: "0x" + "e".repeat(40), // not the deployer
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    // On-chain read succeeds and shows the caller is not the deployer.
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: false, retryable: false });

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);

    expect(res.status).toBe(403);
    // The token row must never be inserted (a user row may be created earlier).
    const insertedToken = mockDbInsert.mock.calls.some(
      ([v]) => v && typeof v === "object" && "tokenAddress" in v,
    );
    expect(insertedToken).toBe(false);
  });

  it("returns a retryable 503 when the on-chain ownership read fails (not a false 403)", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:rpcdown",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: false, retryable: true });

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);

    expect(res.status).toBe(503);
    const insertedToken = mockDbInsert.mock.calls.some(
      ([v]) => v && typeof v === "object" && "tokenAddress" in v,
    );
    expect(insertedToken).toBe(false);
  });

  it("allows deployment with verified Twitter account", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user2",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: { username: "realuser", subject: "12345" },
      linkedFarcaster: undefined,
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user2" }]);
    mockDbUpdate.mockResolvedValue(undefined);
    mockDbInsert.mockReturnValue(undefined);

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);
    // Should proceed past auth (may fail on DB insert but not on auth)
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it("allows deployment with verified Farcaster account (no Twitter)", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user3",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: undefined,
      linkedFarcaster: { fid: 999, username: "alice.fc" },
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user3" }]);
    mockDbUpdate.mockResolvedValue(undefined);

    const { POST } = await import("../route");
    const res = await POST(makeRequest(validBody, "Bearer valid") as any);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it("overrides spoofed wallet address with verified one", async () => {
    const attackerWallet = "0x" + "d".repeat(40);
    const realWallet = "0x" + "e".repeat(40);

    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user4",
      walletAddress: realWallet,
      linkedTwitter: { username: "legit", subject: "111" },
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user4" }]);
    mockDbUpdate.mockResolvedValue(undefined);

    const spoofedBody = { ...validBody, userWalletAddress: attackerWallet };
    const { POST } = await import("../route");
    const res = await POST(makeRequest(spoofedBody, "Bearer valid") as any);

    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
    // The persisted deployer must be the verified wallet, never the body-spoofed one.
    const tokenInsert = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenInsert).toBeTruthy();
    expect(tokenInsert.deployerAddress).toBe(realWallet.toLowerCase());
    expect(tokenInsert.deployerAddress).not.toBe(attackerWallet.toLowerCase());
  });

  it("overrides spoofed Twitter handle with verified one", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user5",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: { username: "realhandle", subject: "222" },
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user5" }]);
    mockDbUpdate.mockResolvedValue(undefined);

    const spoofedBody = {
      ...validBody,
      creatorTwitterHandle: "elonmusk",
      creatorTwitterUserId: "fake-id",
    };
    const { POST } = await import("../route");
    const res = await POST(makeRequest(spoofedBody, "Bearer valid") as any);

    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
    // The saved Twitter handle must be the Privy-verified one, never the body-spoofed one.
    const tokenInsert = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenInsert).toBeTruthy();
    expect(tokenInsert.creatorTwitterHandle).toBe("realhandle");
    expect(tokenInsert.creatorTwitterHandle).not.toBe("elonmusk");
  });

  // Clanker path: the on-chain reward-split re-derivation (verifyClankerRecipients)
  // rejects a client-signed launch that stripped the platform fee cut.
  it("rejects a Clanker launch whose on-chain platform slot was stripped — 403", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user9",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: { username: "legit", subject: "111" },
    });
    // A successful read that shows the platform slot missing (a real bypass).
    mockVerifyClankerRecipients.mockResolvedValue({
      verified: false,
      reason: "platform wallet has 0bps on-chain (expected >= 4500)",
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user9" }]);

    const { POST } = await import("../route");
    const res = await POST(makeRequest({ ...validBody, protocol: "clanker" }, "Bearer valid") as any);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain("platform fee");
  });

  it("fails OPEN on a Clanker verify RPC error — does NOT block the launch", async () => {
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:user10",
      walletAddress: "0x" + "c".repeat(40),
      linkedTwitter: { username: "legit", subject: "111" },
    });
    mockVerifyClankerRecipients.mockResolvedValue({
      verified: false,
      reason: "on-chain read failed: timeout",
      rpcError: true,
    });
    mockDbSelect.mockResolvedValue([{ id: "did:privy:user10" }]);

    const { POST } = await import("../route");
    const res = await POST(makeRequest({ ...validBody, protocol: "clanker" }, "Bearer valid") as any);
    expect(res.status).not.toBe(403); // fail-open: RPC error must not block
  });

  // Old body-based reward validation tests removed — Clanker path is verified
  // on-chain via verifyClankerRecipients; Doppler is legacy (no new deploys).
});
