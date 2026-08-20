/**
 * /api/v1/deploy is the server-signed (gas-wallet-paid) launch path. It mints
 * on-chain, so an un-allow-listed numeraire must be rejected with a 400 BEFORE
 * any deploy transaction is built — a post-mint rejection orphans a live coin.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NVDA_ROBINHOOD, WETH_BASE } from "@/lib/launch/numeraires";

const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const ATTACKER_TOKEN = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
const CREATOR = "0x" + "a".repeat(40);
const DEPLOYED_TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;
const API_KEY = "test-deploy-key";

const mockDeployClankerToken = vi.fn();
// A non-WETH launch prices the numeraire so the starting tick can be repriced
// (a WETH-calibrated tick opened a real MINI coin at ~$0.000013). The route
// refuses with 503 when the price is unavailable, so it must be stubbed.
//
// The export is `priceNumeraireChecked`, NOT `numeraireEthPerUnit`: the route
// switched when the peg sanity bound landed, because a pegged numeraire has to
// fetch ETH/USD to evaluate its own bound. Mocking the old name left this
// module graph with `priceNumeraireChecked === undefined`, which no test here
// noticed — see the note on coverage below.
vi.mock("@/lib/launch/numerairePrice", () => ({
  priceNumeraireChecked: vi.fn(async () => ({
    ethPerUnit: 1 / 1_446_967_679,
    method: "v4-twap",
    samples: 6,
  })),
}));

vi.mock("@/lib/launch/clankerDeploy", () => ({
  deployClankerToken: (...args: any[]) => mockDeployClankerToken(...args),
}));

vi.mock("@/lib/server/verifyClankerRecipients", () => ({
  readClankerPoolId: vi.fn(async () => null),
  readStartingMarketCapEth: vi.fn(async () => null),
}));

vi.mock("@/lib/auth/verifyPrivyToken", () => ({
  getVerifiedSocialsByWallet: vi.fn(async () => null),
}));

vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: () => ({ success: true, remaining: 5, resetAt: Date.now() + 1000 }),
  getClientIp: () => "127.0.0.1",
  createRateLimitHeaders: () => ({}),
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setContext: vi.fn(),
}));

const mockDbSelect = vi.fn();
const mockDbInsert = vi.fn();
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: () => mockDbSelect() }),
      }),
    }),
    insert: () => ({
      values: (...args: any[]) => {
        mockDbInsert(...args);
        return { returning: () => Promise.resolve([{ id: "api_user" }]) };
      },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  },
}));

vi.mock("@/db/schema", () => ({ deployedTokens: {}, users: {} }));

// Keep viem real except for the network-touching clients.
vi.mock("viem", async () => {
  const actual = await vi.importActual<typeof import("viem")>("viem");
  return {
    ...actual,
    createPublicClient: () => ({
      getTransactionCount: async () => 0,
      readContract: async ({ functionName }: { functionName: string }) =>
        functionName === "name" ? "Test Token" : "TEST",
    }),
    createWalletClient: () => ({}),
  };
});

function makeRequest(body: any) {
  return new Request("https://tokens.fun/api/v1/deploy", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
  });
}

const validBody = {
  name: "Test Token",
  symbol: "TEST",
  creatorWallet: CREATOR,
  tokenURI: "ipfs://Qm-image",
};

async function post(body: any) {
  const { POST } = await import("../route");
  return POST(makeRequest(body) as any);
}

/**
 * COVERAGE NOTE — why there is no "launches successfully against a non-WETH
 * numeraire" case in this file.
 *
 * This endpoint pins chainId 8453, and Base is WETH-only by design, so every
 * non-WETH numeraire is a 400 here and the pricing call is structurally
 * unreachable. That is exactly why the stale mock above went unnoticed: nothing
 * in this file ever touched it.
 *
 * The moment this route becomes multi-chain, that stops being true and the
 * gas-wallet mint path needs a real non-WETH success case asserting the tick was
 * repriced. `lib/launch/__tests__/gasWalletDeployNumeraire.test.ts` covers the
 * equivalent path for the sponsored launch today.
 */
describe("POST /api/v1/deploy — numeraire allow-list", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("DEPLOY_API_KEY", API_KEY);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
    vi.stubEnv("ADMIN_WALLET_ADDRESS", "0x" + "d".repeat(40));
    vi.stubEnv("NEXT_PUBLIC_BUYBACK_WALLET", "0x" + "e".repeat(40));
    mockDbSelect.mockResolvedValue([]);
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rejects a real-but-not-allow-listed ERC20 (USDC) — 400, no mint", async () => {
    const res = await post({ ...validBody, numeraire: USDC_BASE });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/not allow-listed/i);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
  });

  it("rejects an arbitrary attacker address — 400, no mint", async () => {
    const res = await post({ ...validBody, numeraire: ATTACKER_TOKEN });
    expect(res.status).toBe(400);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
  });

  it("rejects malformed input — 400, no mint", async () => {
    for (const bad of ["not-an-address", "0x123", "javascript:alert(1)", 42]) {
      vi.clearAllMocks();
      mockDbSelect.mockResolvedValue([]);
      const res = await post({ ...validBody, numeraire: bad });
      expect(res.status, `numeraire=${JSON.stringify(bad)}`).toBe(400);
      expect(mockDeployClankerToken).not.toHaveBeenCalled();
    }
  });

  it("400s a Robinhood numeraire on a Base launch — Base is WETH-only", async () => {
    // This request names no chainId, so it launches on Base. Non-WETH numeraires
    // are admissible only on Robinhood, so it must be rejected rather than
    // silently minting a WETH pool. (The endpoint itself is no longer Base-only:
    // see chain.test.ts for the multi-chain contract.)
    const res = await post({ ...validBody, numeraire: NVDA_ROBINHOOD });
    expect(res.status).toBe(400);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
  });

  it("defaults to WETH when no numeraire is given — existing callers unchanged", async () => {
    const res = await post(validBody);
    expect(res.status).toBe(200);
    const config = mockDeployClankerToken.mock.calls[0][0];
    expect(config.pool.pairedToken).toBe("WETH");
    const tokenRow = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenRow?.pairedToken?.toLowerCase()).toBe(WETH_BASE);
  });
});
