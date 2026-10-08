/**
 * EarnKit-key launches get their own rolling-24h, per-wallet cap of 10 —
 * separate from the website's cumulative calendar-day cap
 * (MAX_TOKENS_PER_USER_PER_DAY, default 2). An audit found EarnKit launches
 * counting against (and exhausting) that website cap; this decouples them.
 *
 * Covers:
 *   - EarnKit caller blocked at 10 EarnKit launches in the last 24h
 *   - EarnKit caller NOT blocked by non-EarnKit (website-sourced) launches
 *   - the website's own cap is byte-for-byte unchanged (still 2/day default,
 *     still counts every source, still no retry_after)
 *   - the EarnKit 429 carries retry_after as both an ISO timestamp and
 *     seconds, in the body AND the Retry-After header
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";

const CREATOR = "0x" + "a".repeat(40);
const DEPLOYED_TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;
const MAIN_KEY = "test-deploy-key";
const EARNKIT_KEY = "test-earnkit-key";
const SAFE = "0x" + "5".repeat(40);
const BONUS = "0x" + "6".repeat(40);
const ADMIN = "0x" + "d".repeat(40);
const BUYBACK = "0x" + "e".repeat(40);
const USER_ID = "api_user_1";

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

const NOW = new Date("2026-10-08T12:00:00.000Z");

/** This wallet's prior deployedTokens rows (fixture, mutated per test). */
let priorRows: { userId: string; source: string; createdAt: Date }[] = [];
const mockDbInsert = vi.fn();

/**
 * Render a drizzle predicate to real SQL + params and keep only the fixture
 * rows that predicate would actually select — same approach as chain.test.ts,
 * so a wrong WHERE clause (wrong user, wrong source, wrong window) fails the
 * test instead of passing vacuously.
 */
function filterByPredicate(rows: typeof priorRows, predicate: any): typeof priorRows {
  if (!predicate) return rows;
  let rendered: { sql: string; params: unknown[] };
  try {
    const q = new PgDialect().sqlToQuery(predicate);
    rendered = { sql: q.sql, params: q.params as unknown[] };
  } catch {
    return rows;
  }
  const sqlText = rendered.sql;
  const params = rendered.params;

  return rows.filter((r) => {
    // user_id = $
    if (/"user_id"\s*=/.test(sqlText)) {
      const idx = [...sqlText.matchAll(/"user_id"\s*=\s*\$(\d+)/g)].map((m) => Number(m[1]) - 1);
      if (idx.length && !idx.some((i) => params[i] === r.userId)) return false;
    }
    // source = $
    if (/"source"\s*=/.test(sqlText)) {
      const idx = [...sqlText.matchAll(/"source"\s*=\s*\$(\d+)/g)].map((m) => Number(m[1]) - 1);
      if (idx.length && !idx.some((i) => params[i] === r.source)) return false;
    }
    // created_at >= $
    if (/"created_at"\s*>=/.test(sqlText)) {
      const idx = [...sqlText.matchAll(/"created_at"\s*>=\s*\$(\d+)/g)].map((m) => Number(m[1]) - 1);
      if (idx.length) {
        const bound = idx.map((i) => params[i] as Date)[0];
        if (bound && r.createdAt.getTime() < new Date(bound).getTime()) return false;
      }
    }
    return true;
  });
}

function selectResult(table: any, fields: any): any[] {
  let name = "";
  try {
    name = getTableName(table);
  } catch {
    return [];
  }
  if (name === "users") return [{ id: USER_ID }];
  if (name === "deployed_tokens") return priorRows as any[];
  return [];
}

vi.mock("@/db", () => ({
  db: {
    select: (fields?: any) => ({
      from: (table: any) => ({
        where: (predicate?: any) => {
          const rows = selectResult(table, fields);
          const matched = filterByPredicate(rows as any, predicate);
          const projected =
            fields && "total" in fields
              ? [{ total: matched.length }]
              : fields && "createdAt" in fields
                ? matched
                    .slice()
                    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
                    .map((r) => ({ createdAt: r.createdAt }))
                : fields && "id" in fields
                  ? [{ id: USER_ID }]
                  : matched;
          const thenable: any = Promise.resolve(projected);
          thenable.limit = (n: number) => Promise.resolve(projected.slice(0, n));
          thenable.orderBy = () => thenable;
          return thenable;
        },
      }),
    }),
    insert: () => ({
      values: (...args: any[]) => {
        mockDbInsert(...args);
        return { returning: () => Promise.resolve([{ id: USER_ID }]) };
      },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  },
}));

// Real schema (not mocked) so the predicate above renders to actual SQL —
// see chain.test.ts for why stubbing @/db/schema would make this vacuous.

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

/** `n` EarnKit-sourced rows for this wallet's user, spaced 1 minute apart, newest `ageMs` ago. */
function earnkitRows(n: number, ageMs: (i: number) => number): typeof priorRows {
  return Array.from({ length: n }, (_, i) => ({
    userId: USER_ID,
    source: "earnkit",
    createdAt: new Date(NOW.getTime() - ageMs(i)),
  }));
}

describe("POST /api/v1/deploy — EarnKit per-wallet daily launch cap", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.stubEnv("DEPLOY_API_KEY", MAIN_KEY);
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", EARNKIT_KEY);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
    vi.stubEnv("ADMIN_WALLET_ADDRESS", ADMIN);
    vi.stubEnv("NEXT_PUBLIC_BUYBACK_WALLET", BUYBACK);
    vi.stubEnv("EARNKIT_SAFE", SAFE);
    vi.stubEnv("EARNKIT_BONUS_WALLET", BONUS);
    priorRows = [];
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("allows an EarnKit launch when the wallet has 9 EarnKit launches in the last 24h", async () => {
    priorRows = earnkitRows(9, (i) => (i + 1) * 60_000);
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalled();
  });

  it("blocks the 11th EarnKit launch when 10 already landed in the last 24h", async () => {
    priorRows = earnkitRows(10, (i) => (i + 1) * 60_000);
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(429);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toMatch(/EarnKit daily launch limit reached \(10\/wallet\/day\)/);
  });

  it("does not count website (non-EarnKit-sourced) launches toward the EarnKit cap", async () => {
    // 20 website launches for the same wallet — none of them EarnKit-sourced.
    priorRows = Array.from({ length: 20 }, (_, i) => ({
      userId: USER_ID,
      source: "api",
      createdAt: new Date(NOW.getTime() - (i + 1) * 60_000),
    }));
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalled();
  });

  it("does not count an EarnKit launch from more than 24h ago (rolling window)", async () => {
    // 10 EarnKit launches, but all just outside the 24h window.
    priorRows = earnkitRows(10, (i) => 24 * 60 * 60_000 + (i + 1) * 60_000);
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalled();
  });

  it("carries retry_after as an ISO time + seconds in the body, and Retry-After header, on the 429", async () => {
    // Oldest of the 10 EarnKit launches is 23h ago — the next slot opens in 1h.
    priorRows = [
      ...earnkitRows(9, (i) => (i + 1) * 60_000),
      { userId: USER_ID, source: "earnkit", createdAt: new Date(NOW.getTime() - 23 * 60 * 60_000) },
    ];
    const res = await post(validBody, EARNKIT_KEY);
    expect(res.status).toBe(429);
    const data = await res.json();

    const expectedRetryAt = new Date(NOW.getTime() - 23 * 60 * 60_000 + 24 * 60 * 60_000);
    expect(data.retry_after.at).toBe(expectedRetryAt.toISOString());
    expect(data.retry_after.seconds).toBe(3600);
    expect(res.headers.get("Retry-After")).toBe("3600");
  });

  it("website launches keep their current cumulative daily cap (default 2/day), unaffected by this change", async () => {
    // 2 launches today for this wallet, ANY source — the pre-existing cap counts all sources.
    priorRows = [
      { userId: USER_ID, source: "earnkit", createdAt: new Date(NOW.getTime() - 60_000) },
      { userId: USER_ID, source: "api", createdAt: new Date(NOW.getTime() - 120_000) },
    ];
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(429);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toBe("Daily token limit reached (2/day). Try again tomorrow.");
    // Unchanged shape: no retry_after field, no Retry-After header, for the website cap.
    expect(data.retry_after).toBeUndefined();
    expect(res.headers.get("Retry-After")).toBeNull();
  });

  it("website launches: a single launch today still passes (cap not hit)", async () => {
    priorRows = [{ userId: USER_ID, source: "api", createdAt: new Date(NOW.getTime() - 60_000) }];
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalled();
  });

  it("respects a custom MAX_TOKENS_PER_USER_PER_DAY for the website cap, unaffected by the EarnKit cap", async () => {
    vi.stubEnv("MAX_TOKENS_PER_USER_PER_DAY", "5");
    priorRows = Array.from({ length: 5 }, (_, i) => ({
      userId: USER_ID,
      source: "api",
      createdAt: new Date(NOW.getTime() - (i + 1) * 60_000),
    }));
    const res = await post(validBody, MAIN_KEY);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("Daily token limit reached (5/day). Try again tomorrow.");
  });
});
