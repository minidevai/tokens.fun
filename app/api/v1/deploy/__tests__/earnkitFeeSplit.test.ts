/**
 * EarnKit launches (v2.5) get a 4-way Clanker reward split instead of the
 * default 3-way one: platform (EarnKit's Safe) 30 / creator 40 / MINI buyback
 * 10 / builder bonus wallet 20, vs. the main caller's platform 50 / creator 40
 * / MINI buyback 10. Everything here mints on-chain, so a misconfiguration
 * must 503 BEFORE any deploy transaction is built — see numeraire.test.ts for
 * why that order matters.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const CREATOR = "0x" + "a".repeat(40);
const DEPLOYED_TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;
const MAIN_KEY = "test-deploy-key";
const EARNKIT_KEY = "test-earnkit-key";
const SAFE = "0x" + "5".repeat(40);
const BONUS = "0x" + "6".repeat(40);
const ADMIN = "0x" + "d".repeat(40);
const BUYBACK = "0x" + "e".repeat(40);

const mockDeployClankerToken = vi.fn();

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

function makeRequest(body: any, bearer: string) {
  return new Request("https://tokens.fun/api/v1/deploy", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
    body: JSON.stringify(body),
  });
}

const validBody = {
  name: "Test Token",
  symbol: "TEST",
  creatorWallet: CREATOR,
  tokenURI: "ipfs://Qm-image",
};

async function post(body: any, bearer: string) {
  const { POST } = await import("../route");
  return POST(makeRequest(body, bearer) as any);
}

describe("POST /api/v1/deploy — EarnKit fee split", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("DEPLOY_API_KEY", MAIN_KEY);
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", EARNKIT_KEY);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
    vi.stubEnv("ADMIN_WALLET_ADDRESS", ADMIN);
    vi.stubEnv("NEXT_PUBLIC_BUYBACK_WALLET", BUYBACK);
    vi.stubEnv("EARNKIT_SAFE", SAFE);
    vi.stubEnv("EARNKIT_BONUS_WALLET", BONUS);
    mockDbSelect.mockResolvedValue([]);
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("gives an EarnKit caller the 4-way split (Safe 30 / creator 40 / MINI 10 / bonus 20)", async () => {
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(200);
    const data = await res.json();

    // What actually goes on chain: the exact 4 reward recipients Clanker will mint with.
    const config = mockDeployClankerToken.mock.calls[0][0];
    expect(config.rewards.recipients).toEqual([
      { admin: SAFE, recipient: SAFE, bps: 3000, token: "Paired" },
      { admin: CREATOR, recipient: CREATOR, bps: 4000, token: "Paired" },
      { admin: SAFE, recipient: BUYBACK, bps: 1000, token: "Paired" },
      { admin: SAFE, recipient: BONUS, bps: 2000, token: "Paired" },
    ]);

    expect(data.feeSplit).toMatchObject({
      platform: 30,
      creator: 40,
      miniBuyback: 10,
      bonus: 20,
    });

    const tokenRow = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenRow?.source).toBe("earnkit");
    expect(tokenRow?.rewardRecipients).toEqual([
      { recipient: SAFE, admin: SAFE, bps: 3000 },
      { recipient: CREATOR, admin: CREATOR, bps: 4000 },
      { recipient: BUYBACK, admin: SAFE, bps: 1000 },
      { recipient: BONUS, admin: SAFE, bps: 2000 },
    ]);
  });

  it("leaves the main caller's split unchanged (platform 50 / creator 40 / MINI 10)", async () => {
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(200);
    const data = await res.json();

    const config = mockDeployClankerToken.mock.calls[0][0];
    expect(config.rewards.recipients).toEqual([
      { admin: ADMIN, recipient: ADMIN, bps: 5000, token: "Paired" },
      { admin: CREATOR, recipient: CREATOR, bps: 4000, token: "Paired" },
      { admin: BUYBACK, recipient: BUYBACK, bps: 1000, token: "Paired" },
    ]);

    expect(data.feeSplit).toMatchObject({
      platform: 50,
      creator: 40,
      miniBuyback: 10,
    });
    expect(data.feeSplit.bonus).toBeUndefined();

    const tokenRow = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenRow?.source).toBe("api");
    expect(tokenRow?.rewardRecipients).toEqual([
      { recipient: ADMIN, admin: ADMIN, bps: 5000 },
      { recipient: CREATOR, admin: CREATOR, bps: 4000 },
      { recipient: BUYBACK, admin: BUYBACK, bps: 1000 },
    ]);
  });

  it("rejects a main caller's spoofed source:\"earnkit\" — rewritten to \"api\", 3-way split", async () => {
    const res = await post({ ...validBody, source: "earnkit" }, MAIN_KEY);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.feeSplit).toMatchObject({ platform: 50, creator: 40, miniBuyback: 10 });
    expect(data.feeSplit.bonus).toBeUndefined();

    const tokenRow = mockDbInsert.mock.calls
      .map(([v]) => v)
      .find((v) => v && typeof v === "object" && "tokenAddress" in v);
    expect(tokenRow?.source).toBe("api");
    expect(tokenRow?.rewardRecipients).toEqual([
      { recipient: ADMIN, admin: ADMIN, bps: 5000 },
      { recipient: CREATOR, admin: CREATOR, bps: 4000 },
      { recipient: BUYBACK, admin: BUYBACK, bps: 1000 },
    ]);
  });

  it("503s an EarnKit caller before minting, before any DB read, when EARNKIT_SAFE is missing", async () => {
    vi.stubEnv("EARNKIT_SAFE", "");
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.error).toBe("EarnKit fee split isn't configured");
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
    // The check now sits next to the gas-wallet check, ahead of the daily-limit DB read.
    expect(mockDbSelect).not.toHaveBeenCalled();
  });

  it("503s an EarnKit caller before minting, before any DB read, when EARNKIT_BONUS_WALLET is invalid", async () => {
    vi.stubEnv("EARNKIT_BONUS_WALLET", "not-an-address");
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.error).toBe("EarnKit fee split isn't configured");
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
    expect(mockDbSelect).not.toHaveBeenCalled();
  });

  it("Base only: an EarnKit caller on another chain keeps the pre-v2.5 3-way split (no Safe slot, no bonus slot)", async () => {
    const res = await post({ ...validBody, chainId: 4663 }, EARNKIT_KEY);
    expect(res.status).toBe(200);
    const data = await res.json();
    const config = mockDeployClankerToken.mock.calls[0][0];
    expect(config.rewards.recipients).toEqual([
      { admin: ADMIN, recipient: ADMIN, bps: 5000, token: "Paired" },
      { admin: CREATOR, recipient: CREATOR, bps: 4000, token: "Paired" },
      { admin: BUYBACK, recipient: BUYBACK, bps: 1000, token: "Paired" },
    ]);
    expect(data.feeSplit).toMatchObject({ platform: 50, creator: 40, miniBuyback: 10 });
    expect(data.feeSplit.bonus).toBeUndefined();
    for (const r of config.rewards.recipients) {
      expect(r.recipient).not.toBe(SAFE);
      expect(r.recipient).not.toBe(BONUS);
    }
  });

  it("503s an EarnKit caller before any DB read when the split's wallets aren't distinct", async () => {
    for (const [name, value] of [["EARNKIT_BONUS_WALLET", SAFE], ["EARNKIT_BONUS_WALLET", BUYBACK.toUpperCase().replace("0X", "0x")], ["EARNKIT_SAFE", BUYBACK]] as const) {
      vi.clearAllMocks();
      vi.stubEnv("EARNKIT_SAFE", SAFE);
      vi.stubEnv("EARNKIT_BONUS_WALLET", BONUS);
      vi.stubEnv(name, value);
      vi.resetModules();
      const res = await post(validBody, EARNKIT_KEY);
      expect(res.status, `${name}=${value}`).toBe(503);
      expect((await res.json()).error).toBe("EarnKit fee split isn't configured");
      expect(mockDeployClankerToken).not.toHaveBeenCalled();
      expect(mockDbSelect).not.toHaveBeenCalled();
    }
  });

  it("400s an EarnKit creator wallet that is the Safe, the bonus wallet or the buyback wallet (any case)", async () => {
    for (const wallet of [SAFE, BONUS, BUYBACK, BONUS.toUpperCase().replace("0X", "0x")]) {
      vi.clearAllMocks();
      mockDbSelect.mockResolvedValue([]);
      const res = await post({ ...validBody, creatorWallet: wallet }, EARNKIT_KEY);
      expect(res.status, wallet).toBe(400);
      expect((await res.json()).error).toMatch(/creatorWallet can't be/);
      expect(mockDeployClankerToken).not.toHaveBeenCalled();
    }
    // The main caller's v2.4 behaviour is unchanged.
    vi.clearAllMocks();
    mockDbSelect.mockResolvedValue([]);
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
    expect((await post({ ...validBody, creatorWallet: BONUS }, MAIN_KEY)).status).toBe(200);
  });

  it("the main caller is unaffected by a missing EarnKit configuration", async () => {
    vi.stubEnv("EARNKIT_SAFE", "");
    vi.stubEnv("EARNKIT_BONUS_WALLET", "");
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalled();
  });
});
