/**
 * Every refusal /api/v1/deploy returns BEFORE any transaction is broadcast
 * must say so in the body: `minted: false`. That covers the 4xx responses,
 * the 503 for pending transactions, a pre-broadcast revert, and the 429s.
 *
 * A response from after a broadcast (the 200 success) — or where the route
 * genuinely can't tell whether a tx went out (the deploy-timeout 502, and
 * any other 5xx not explicitly in that set, e.g. a misconfigured-server 503
 * or the generic catch-all 500) — must NEVER carry `minted: false`. Those are
 * left exactly as they were.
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
const BOT_USER_ID = "1516100016812793858";

const mockDeployClankerToken = vi.fn();
const mockGetTransactionCount = vi.fn();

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

/** Fixtures the db mock below dispatches on, reset per test. */
let usersIdFixture: { id: string }[] = [{ id: "api_user" }];
let botUserFixture: { revoked: boolean; handle: string | null; twitterUserId: string | null }[] = [
  { revoked: false, handle: "DefiDevrel", twitterUserId: BOT_USER_ID },
];
let dailyCountFixture = 0;
let earnkitOldestFixture: Date = new Date();
let duplicateLaunchFixture: any[] = [];

const mockDbInsert = vi.fn();

function selectResult(fields: any): any[] {
  if (fields && "total" in fields) return [{ total: dailyCountFixture }];
  if (fields && "createdAt" in fields) return [{ createdAt: earnkitOldestFixture }];
  if (fields && "revoked" in fields) return botUserFixture;
  if (fields && "tokenAddress" in fields) return duplicateLaunchFixture;
  if (fields && "id" in fields) return usersIdFixture;
  return [];
}

vi.mock("@/db", () => ({
  db: {
    select: (fields?: any) => ({
      from: (_table: any) => ({
        where: (_predicate?: any) => {
          const rows = selectResult(fields);
          const thenable: any = Promise.resolve(rows);
          thenable.limit = (n: number) => Promise.resolve(rows.slice(0, n));
          thenable.orderBy = () => thenable;
          return thenable;
        },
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

vi.mock("viem", async () => {
  const actual = await vi.importActual<typeof import("viem")>("viem");
  return {
    ...actual,
    createPublicClient: () => ({
      getTransactionCount: (...args: any[]) => mockGetTransactionCount(...args),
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
    body: typeof body === "string" ? body : JSON.stringify(body),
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

describe("POST /api/v1/deploy — minted:false on pre-broadcast refusals", () => {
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
    usersIdFixture = [{ id: "api_user" }];
    botUserFixture = [{ revoked: false, handle: "DefiDevrel", twitterUserId: BOT_USER_ID }];
    dailyCountFixture = 0;
    earnkitOldestFixture = new Date();
    duplicateLaunchFixture = [];
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
    mockGetTransactionCount.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("401 (no/invalid API key) carries minted:false", async () => {
    const res = await post(validBody, "wrong-key");
    expect(res.status).toBe(401);
    expect((await res.json()).minted).toBe(false);
  });

  it("400 (missing required field) carries minted:false", async () => {
    const res = await post({ ...validBody, name: "" }, MAIN_KEY);
    expect(res.status).toBe(400);
    expect((await res.json()).minted).toBe(false);
  });

  it("403 (bot launch, X not linked) carries minted:false", async () => {
    botUserFixture = [];
    const res = await post({ ...validBody, source: "x-bot", sourceUserId: BOT_USER_ID }, MAIN_KEY);
    expect(res.status).toBe(403);
    expect((await res.json()).minted).toBe(false);
  });

  it("409 (duplicate launch) carries minted:false", async () => {
    duplicateLaunchFixture = [
      {
        tokenAddress: "0x" + "f".repeat(40),
        symbol: "TEST",
        chainId: 8453,
        sourceUserId: BOT_USER_ID,
        creatorTwitterUserId: BOT_USER_ID,
        isActive: true,
      },
    ];
    const res = await post({ ...validBody, source: "x-bot", sourceUserId: BOT_USER_ID }, MAIN_KEY);
    expect(res.status).toBe(409);
    expect((await res.json()).minted).toBe(false);
  });

  it("429 (website daily cap) carries minted:false", async () => {
    dailyCountFixture = 2; // default MAX_TOKENS_PER_USER_PER_DAY
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(429);
    expect((await res.json()).minted).toBe(false);
  });

  it("429 (EarnKit per-wallet cap) carries minted:false alongside retry_after", async () => {
    dailyCountFixture = 10; // EARNKIT_MAX_LAUNCHES_PER_WALLET_PER_DAY
    earnkitOldestFixture = new Date(Date.now() - 23 * 60 * 60 * 1000);
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.minted).toBe(false);
    expect(data.retry_after).toBeDefined();
  });

  it("503 (pending transactions never clear) carries minted:false", async () => {
    // Real timers: the route's pending-tx wait loop is a plain 30s/3s poll with
    // no injection point, and faking it reliably raced against the dynamic
    // `import("../route")` inside post(). 30s of real wait is within the
    // per-test timeout below.
    mockGetTransactionCount.mockImplementation(async ({ blockTag }: any) =>
      blockTag === "pending" ? 1 : 0,
    );
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(503);
    expect((await res.json()).minted).toBe(false);
  }, 40_000);

  it("500 (pre-broadcast revert) carries minted:false", async () => {
    mockDeployClankerToken.mockRejectedValue(new Error("execution reverted: Insufficient liquidity"));
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(500);
    expect((await res.json()).minted).toBe(false);
  });
});

describe("POST /api/v1/deploy — minted:false NEVER appears after broadcast or when it's unknown", () => {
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
    usersIdFixture = [{ id: "api_user" }];
    botUserFixture = [{ revoked: false, handle: "DefiDevrel", twitterUserId: BOT_USER_ID }];
    dailyCountFixture = 0;
    earnkitOldestFixture = new Date();
    duplicateLaunchFixture = [];
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
    mockGetTransactionCount.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("200 success (after broadcast) has no minted:false", async () => {
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.minted).not.toBe(false);
    expect(data).not.toHaveProperty("minted");
  });

  it("502 deploy timeout (can't tell if it broadcast) has no minted:false", async () => {
    mockDeployClankerToken.mockRejectedValue(new Error("Request timeout: ETIMEDOUT"));
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.minted).not.toBe(false);
    expect(data).not.toHaveProperty("minted");
  });

  it("503 server misconfiguration (gas wallet unset) has no minted:false", async () => {
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "");
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.minted).not.toBe(false);
    expect(data).not.toHaveProperty("minted");
  });

  it("generic 500 (malformed request body, unexpected error) has no minted:false", async () => {
    const res = await post("not valid json {{{", MAIN_KEY);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe("Internal server error");
    expect(data.minted).not.toBe(false);
    expect(data).not.toHaveProperty("minted");
  });
});
