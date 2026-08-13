/**
 * SECURITY GATE: /api/save-deployment must never persist a client-chosen
 * numeraire that is not on the server-side allow-list.
 *
 * On-chain verification is disabled on this route (see the long comment in the
 * handler), so `body.pairedToken` used to be written to the `paired_token`
 * column verbatim. That column is what /api/pool-info and /api/pool-key rebuild
 * the traded Uniswap v4 pool key from — a poisoned value steers buyers at a pool
 * of the attacker's choosing. A client-side check proves nothing; this is the
 * server-side one.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NVDA_ROBINHOOD, WETH_BASE } from "@/lib/launch/numeraires";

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
  referralCodes: {},
}));

vi.mock("@sentry/nextjs", () => ({
  setContext: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock("@/lib/contracts/dopplerContracts", () => ({
  DOPPLER_CONTRACTS: { MINI: "0x0000000000000000000000000000000000000000" },
}));

/** A real, liquid, deliberately NOT-allow-listed ERC20 (USDC on Base). */
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const ATTACKER_TOKEN = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
const WALLET = "0x" + "c".repeat(40);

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
  userWalletAddress: WALLET,
  deployerAddress: WALLET,
  protocol: "clanker",
  chainId: 8453,
};

/** The token row the route inserted (a user row may be inserted first). */
function insertedTokenRow() {
  return mockDbInsert.mock.calls
    .map(([v]) => v)
    .find((v) => v && typeof v === "object" && "tokenAddress" in v);
}

async function post(body: any) {
  const { POST } = await import("../route");
  return POST(makeRequest(body) as any);
}

describe("POST /api/save-deployment — numeraire allow-list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbSelect.mockResolvedValue([]);
    mockDbUpdate.mockResolvedValue(undefined);
    mockVerifyDeployerOwnership.mockResolvedValue({ ok: true });
    mockVerifyClankerRecipients.mockResolvedValue({
      verified: true,
      protocol: "clanker",
      poolHook: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc",
      poolId: "0x" + "e".repeat(64),
    });
    mockReadStartingMarketCapEth.mockResolvedValue(null);
    mockVerifyPrivyToken.mockResolvedValue({
      privyUserId: "did:privy:numeraire",
      walletAddress: WALLET,
      linkedWalletAddresses: [WALLET],
      linkedTwitter: undefined,
      linkedFarcaster: undefined,
    });
  });

  // ── Rejection: the whole point of the gate ────────────────────────────
  it("rejects a real-but-not-allow-listed ERC20 (USDC) — 400, nothing persisted", async () => {
    const res = await post({ ...validBody, pairedToken: USDC_BASE });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/not allow-listed/i);
    expect(data.error).toContain(USDC_BASE);
    expect(insertedTokenRow()).toBeUndefined();
  });

  it("rejects an arbitrary attacker address — 400", async () => {
    const res = await post({ ...validBody, pairedToken: ATTACKER_TOKEN });
    expect(res.status).toBe(400);
    expect(insertedTokenRow()).toBeUndefined();
  });

  it("rejects malformed pairedToken input — 400 each", async () => {
    for (const bad of ["not-an-address", "0x123", "javascript:alert(1)", 42, { evil: true }, []]) {
      vi.clearAllMocks();
      mockDbSelect.mockResolvedValue([]);
      mockVerifyDeployerOwnership.mockResolvedValue({ ok: true });
      mockVerifyPrivyToken.mockResolvedValue({
        privyUserId: "did:privy:numeraire",
        walletAddress: WALLET,
        linkedWalletAddresses: [WALLET],
      });
      const res = await post({ ...validBody, pairedToken: bad });
      expect(res.status, `pairedToken=${JSON.stringify(bad)}`).toBe(400);
      expect(insertedTokenRow()).toBeUndefined();
    }
  });

  it("rejects Base MINI when the chain is Arbitrum — 400 (per-chain scoping)", async () => {
    const res = await post({ ...validBody, chainId: 42161, pairedToken: NVDA_ROBINHOOD });
    expect(res.status).toBe(400);
    expect(insertedTokenRow()).toBeUndefined();
  });

  it("rejects BEFORE spending an on-chain ownership read", async () => {
    await post({ ...validBody, pairedToken: USDC_BASE });
    expect(mockVerifyDeployerOwnership).not.toHaveBeenCalled();
  });

  // ── Acceptance: the feature, and no regression for existing clients ───
  it("accepts WETH on Base and persists it", async () => {
    const res = await post({ ...validBody, pairedToken: WETH_BASE });
    expect(res.status).toBe(200);
    expect(insertedTokenRow()?.pairedToken).toBe(WETH_BASE);
  });

  it("accepts NVDA on Robinhood and persists it", async () => {
    const res = await post({ ...validBody, chainId: 4663, pairedToken: NVDA_ROBINHOOD });
    expect(res.status).toBe(200);
    expect(insertedTokenRow()?.pairedToken).toBe(NVDA_ROBINHOOD);
  });

  it("accepts a checksummed/mixed-case allow-listed address and stores it lower-case", async () => {
    const res = await post({
      ...validBody,
      chainId: 4663,
      pairedToken: "0xD0601CE157DB5BDC3162BBAC2A2C8AF5320D9EEC",
    });
    expect(res.status).toBe(200);
    expect(insertedTokenRow()?.pairedToken).toBe(NVDA_ROBINHOOD);
  });

  it("defaults to WETH when pairedToken is absent — existing clients must not break", async () => {
    const res = await post(validBody);
    expect(res.status).toBe(200);
    expect(insertedTokenRow()?.pairedToken).toBe(WETH_BASE);
  });

  it("defaults to the chain's own WETH on Robinhood when pairedToken is absent", async () => {
    const res = await post({ ...validBody, chainId: 4663 });
    expect(res.status).toBe(200);
    expect(insertedTokenRow()?.pairedToken).toBe(
      "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
    );
  });
});
