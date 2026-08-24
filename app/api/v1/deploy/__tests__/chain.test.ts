/**
 * /api/v1/deploy is the server-signed (gas-wallet-paid) launch path used by the
 * X-bot. It mints on-chain, so every rejection must land BEFORE the deploy tx —
 * a post-mint rejection orphans a live coin.
 *
 * This suite covers the multi-chain contract:
 *   - no chainId          → Base (8453), byte-for-byte the pre-existing behavior
 *   - chainId 4663/42161  → Robinhood / Arbitrum, registry-driven fee model
 *   - anything else       → 400 before any mint
 *   - feeType from body   → ignored; the chain decides
 *   - response echoes chainId so a version-skewed caller can fail closed
 *   - duplicate launch    → 409 with the existing coin URL, no second mint
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { FEE_CONFIGS } from "clanker-sdk";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";


const CREATOR = "0x" + "a".repeat(40);
const DEPLOYED_TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;
const API_KEY = "test-deploy-key";
const BOT_USER_ID = "1516100016812793858";

const mockDeployClankerToken = vi.fn();

vi.mock("@/lib/launch/numerairePrice", () => ({
  // The deploy route prices through priceNumeraireChecked, which wraps
  // numeraireEthPerUnit so a pegged numeraire can satisfy its peg bound.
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

// The route runs several SELECTs before the mint (user lookup, daily cap, the
// x-bot revoke guard, and the new duplicate-launch guard). Dispatching on the
// TABLE + selected fields — instead of call order — keeps these tests from
// breaking every time an unrelated query is added to the route.
const mockDbInsert = vi.fn();
/** Rows the duplicate-launch guard should find. Default: none. */
let priorLaunches: any[] = [];
/** The linked-X user row the bot revoke guard should find. */
let linkedUser: any = { id: "api_user", revoked: false, handle: "DefiDevrel", twitterHandle: "DefiDevrel", twitterUserId: BOT_USER_ID };

/**
 * Render a drizzle predicate to SQL text + params, then keep only the fixture
 * rows it actually selects. Deliberately narrow: it understands the shapes the
 * duplicate guard uses (upper(symbol) = $, IN (...) over source_user_id /
 * creator_twitter_user_id, is_active = true). Anything it cannot interpret is
 * treated as "matches everything" so unrelated queries keep working.
 */
function filterByPredicate(rows: any[], predicate: any): any[] {
  if (!predicate || rows.length === 0) return rows;
  let query: { sql: string; params: unknown[] };
  try {
    const rendered = new PgDialect().sqlToQuery(predicate);
    query = { sql: rendered.sql, params: rendered.params as unknown[] };
  } catch {
    return rows; // not a renderable predicate — don't filter
  }
  const sqlText = query.sql;
  // Only the duplicate-guard shape is interpreted; other queries pass through.
  if (!/upper\("?deployed_tokens"?\."?symbol"?\)/i.test(sqlText)) return rows;

  const params = query.params.map((p) => String(p));
  // First param is the wanted symbol; the rest are candidate author ids.
  const wantedSymbol = params[0];
  const authorIds = params.slice(1).filter((p) => p !== "true");
  const requiresActive = /is_active/i.test(sqlText);

  return rows.filter((r) => {
    if (String(r.symbol ?? "").toUpperCase() !== String(wantedSymbol).toUpperCase()) return false;
    if (authorIds.length > 0) {
      const rowIds = [r.sourceUserId, r.creatorTwitterUserId].filter(Boolean).map(String);
      if (!rowIds.some((id) => authorIds.includes(id))) return false;
    }
    if (requiresActive && r.isActive === false) return false;
    return true;
  });
}

function selectResult(table: any, fields: any): any[] {
  // Dispatch on the TABLE NAME, not object identity: vi.resetModules() gives the
  // route a different module instance of the schema than this file holds, so
  // identity comparison silently fails (and every dispatch returns nothing).
  let name = "";
  try {
    name = getTableName(table);
  } catch {
    return [];
  }
  if (name === "users") return linkedUser ? [linkedUser] : [];
  if (name === "deployed_tokens") {
    // The daily-cap query selects an aggregate; the duplicate guard selects columns.
    if (fields && "total" in fields) return [{ total: 0 }];
    return priorLaunches;
  }
  return [];
}

vi.mock("@/db", () => ({
  db: {
    select: (fields?: any) => ({
      from: (table: any) => ({
        where: (predicate?: any) => {
          // Render the predicate to real SQL + params and MATCH the fixture rows
          // against it. Without this the mock returns rows unconditionally, and a
          // test asserting "409 when a prior launch exists" passes even if the
          // guard's WHERE clause is nonsense — which is exactly the vacuous
          // coverage a review caught on this money-surface guard.
          const rows = selectResult(table, fields);
          const matched = filterByPredicate(rows, predicate);
          // Support both `await …where(…)` and `await …where(…)[.orderBy()].limit(1)`.
          const thenable: any = Promise.resolve(matched);
          thenable.limit = () => Promise.resolve(matched);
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

// NOTE: @/db/schema is deliberately NOT mocked. It is pure drizzle table
// definitions (no connection), and the real columns are what let the predicate
// below render to actual SQL — with a stubbed schema the guard's WHERE clause
// renders to nothing and every duplicate-guard test passes vacuously.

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
  name: "Claw Trade",
  symbol: "CTT",
  creatorWallet: CREATOR,
  tokenURI: "ipfs://Qm-image",
  source: "x-bot",
  sourceUserId: BOT_USER_ID,
};

async function post(body: any) {
  const { POST } = await import("../route");
  return POST(makeRequest(body) as any);
}

/** The config object handed to the Clanker SDK for the (single) mint. */
function sdkConfig() {
  return mockDeployClankerToken.mock.calls[0]?.[0];
}

/** The deployedTokens row handed to db.insert. */
function insertedTokenRow() {
  return mockDbInsert.mock.calls
    .map(([v]) => v)
    .find((v) => v && typeof v === "object" && "tokenAddress" in v);
}

describe("POST /api/v1/deploy — chain selection", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("DEPLOY_API_KEY", API_KEY);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
    vi.stubEnv("ADMIN_WALLET_ADDRESS", "0x" + "d".repeat(40));
    vi.stubEnv("NEXT_PUBLIC_BUYBACK_WALLET", "0x" + "e".repeat(40));
    priorLaunches = [];
    linkedUser = { id: "api_user", revoked: false, handle: "DefiDevrel", twitterHandle: "DefiDevrel", twitterUserId: BOT_USER_ID };
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("defaults to Base when no chainId is given — existing callers unchanged", async () => {
    const res = await post(validBody);
    expect(res.status).toBe(200);
    expect(sdkConfig().chainId).toBe(8453);
    expect(insertedTokenRow()?.chainId).toBe(8453);
  });

  it("launches on Robinhood (4663) with the chain's STATIC fee model", async () => {
    const res = await post({ ...validBody, chainId: 4663 });
    expect(res.status).toBe(200);
    expect(sdkConfig().chainId).toBe(4663);
    // Robinhood only has the static-fee hook enabled — a Dynamic3 config would
    // deploy against a hook that isn't there.
    expect(sdkConfig().fees).toEqual(FEE_CONFIGS.StaticBasic);
    const row = insertedTokenRow();
    expect(row?.chainId).toBe(4663);
    expect(row?.feeType).toBe("static");
    // Locker must be Robinhood's, not Base's — fee claims read this address.
    expect(row?.locker?.toLowerCase()).toBe("0xe4910b09709423afafd995dd76d8a81cf9134a09");
  });

  it("launches on Arbitrum (42161) with the chain's DYNAMIC fee model", async () => {
    const res = await post({ ...validBody, chainId: 42161 });
    expect(res.status).toBe(200);
    expect(sdkConfig().chainId).toBe(42161);
    expect(sdkConfig().fees).toEqual(FEE_CONFIGS.Dynamic3);
    const row = insertedTokenRow();
    expect(row?.chainId).toBe(42161);
    expect(row?.feeType).toBe("dynamic");
    expect(row?.locker?.toLowerCase()).toBe("0xf3622742b1e446d92e45e22923ef11c2fcd55d68");
  });

  it("400s an unsupported or malformed chainId — before any mint", async () => {
    for (const bad of [1, 999, 0, -1, 8454, "solana", "8453", 4663.5, true, {}, []]) {
      // NaN/undefined are deliberately absent: JSON.stringify turns them into
      // null / drops them, so they arrive as "no chainId" (covered above).
      vi.clearAllMocks();
      const res = await post({ ...validBody, chainId: bad });
      expect(res.status, `chainId=${JSON.stringify(bad)}`).toBe(400);
      expect(mockDeployClankerToken, `chainId=${JSON.stringify(bad)}`).not.toHaveBeenCalled();
      expect(mockDbInsert).not.toHaveBeenCalled();
    }
  });

  it("treats an explicit null chainId as 'no chain named' → Base", async () => {
    // `null` is what a caller emits for `parsed.chain ?? null` when the tweet
    // named no chain. Rejecting it would break every unqualified launch, and it
    // cannot smuggle a wrong chain — so it means Base, same as omitting it.
    const res = await post({ ...validBody, chainId: null });
    expect(res.status).toBe(200);
    expect(sdkConfig().chainId).toBe(8453);
  });

  it("ignores a client-supplied feeType — the chain decides", async () => {
    // The X-bot has always sent feeType:"dynamic". On Robinhood that is wrong,
    // and the client must not be able to pick the fee model regardless.
    const res = await post({ ...validBody, chainId: 4663, feeType: "dynamic" });
    expect(res.status).toBe(200);
    expect(sdkConfig().fees).toEqual(FEE_CONFIGS.StaticBasic);
    expect(insertedTokenRow()?.feeType).toBe("static");
  });

  it("echoes the launch chainId in the response so a skewed caller can fail closed", async () => {
    const base = await post(validBody);
    expect((await base.json()).chainId).toBe(8453);

    vi.clearAllMocks();
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
    const rh = await post({ ...validBody, chainId: 4663 });
    expect((await rh.json()).chainId).toBe(4663);
  });

  it("returns the launch chain's explorer URL, not always basescan", async () => {
    const res = await post({ ...validBody, chainId: 42161 });
    const urls = (await res.json()).urls;
    expect(JSON.stringify(urls)).toContain("arbiscan.io");
    expect(JSON.stringify(urls)).not.toContain("basescan.org");
  });
});

describe("POST /api/v1/deploy — duplicate launch guard", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("DEPLOY_API_KEY", API_KEY);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
    vi.stubEnv("ADMIN_WALLET_ADDRESS", "0x" + "d".repeat(40));
    vi.stubEnv("NEXT_PUBLIC_BUYBACK_WALLET", "0x" + "e".repeat(40));
    priorLaunches = [];
    linkedUser = { id: "api_user", revoked: false, handle: "DefiDevrel", twitterHandle: "DefiDevrel", twitterUserId: BOT_USER_ID };
    mockDeployClankerToken.mockResolvedValue({ tokenAddress: DEPLOYED_TOKEN, txHash: TX });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("409s when this author already launched this symbol — no second mint", async () => {
    const existing = {
      tokenAddress: "0x" + "f".repeat(40),
      symbol: "CTT",
      chainId: 8453,
      sourceUserId: BOT_USER_ID,
      creatorTwitterUserId: BOT_USER_ID,
      isActive: true,
    };
    priorLaunches = [existing];

    const res = await post(validBody);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe("already_launched");
    expect(data.tokenUrl).toContain(existing.tokenAddress);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
  });

  it("409s regardless of the requested chain — one ticker per author, globally", async () => {
    priorLaunches = [{
      tokenAddress: "0x" + "f".repeat(40),
      symbol: "CTT",
      chainId: 8453,
      sourceUserId: BOT_USER_ID,
      creatorTwitterUserId: BOT_USER_ID,
      isActive: true,
    }];

    // "launch $CTT on arbitrum too" — still blocked (decision 2026-08-18).
    const res = await post({ ...validBody, chainId: 42161 });
    expect(res.status).toBe(409);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
  });

  it("does NOT block a non-bot caller that happens to send sourceUserId", async () => {
    // sourceUserId is a PER-PLATFORM namespace: minidev-backend sends a minidev
    // user id, minidev-farcaster sends a Farcaster FID. Keying the guard on its
    // presence would permanently stop those users relaunching a ticker (and
    // could false-409 on an FID/Twitter-id numeric collision). Bot launches only.
    priorLaunches = [{
      tokenAddress: "0x" + "f".repeat(40),
      symbol: "CTT",
      chainId: 8453,
      sourceUserId: BOT_USER_ID,
      creatorTwitterUserId: BOT_USER_ID,
      isActive: true,
    }];
    const res = await post({ ...validBody, source: "minidev", sourceUserId: BOT_USER_ID });
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalledTimes(1);
  });

  it("blocks on the SERVER-resolved X id even when the caller sends none", async () => {
    // The guard defends against the caller's own misparse, so the caller must not
    // be able to void it by omitting or faking sourceUserId. Identity comes from
    // users.twitterUserId, looked up server-side by wallet.
    priorLaunches = [{
      tokenAddress: "0x" + "f".repeat(40),
      symbol: "CTT",
      chainId: 8453,
      sourceUserId: null,
      creatorTwitterUserId: BOT_USER_ID, // matches the server-resolved id
      isActive: true,
    }];
    const res = await post({ ...validBody, sourceUserId: "" });
    expect(res.status).toBe(409);
    expect(mockDeployClankerToken).not.toHaveBeenCalled();
  });

  it("does not block a ticker whose only prior launch is deactivated", async () => {
    priorLaunches = [{
      tokenAddress: "0x" + "f".repeat(40),
      symbol: "CTT",
      chainId: 8453,
      sourceUserId: BOT_USER_ID,
      creatorTwitterUserId: BOT_USER_ID,
      isActive: false,
    }];
    const res = await post(validBody);
    expect(res.status).toBe(200);
  });

  it("allows the same author to launch a DIFFERENT symbol", async () => {
    priorLaunches = []; // no matching prior launch
    const res = await post({ ...validBody, symbol: "OTHER" });
    expect(res.status).toBe(200);
    expect(mockDeployClankerToken).toHaveBeenCalledTimes(1);
  });

  it("does not block launches with no source user id (web launches)", async () => {
    const res = await post({ name: "Web Coin", symbol: "WEB", creatorWallet: CREATOR, tokenURI: "ipfs://x" });
    expect(res.status).toBe(200);
  });
});
