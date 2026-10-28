/**
 * /api/v1/deploy (v3): EarnKit's key only, Base only, Safe 60 / creator 40. Every refusal comes before a mint.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const CREATOR = "0x" + "a".repeat(40);
const TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;
const KEY = "test-earnkit-key";
const SAFE = "0x" + "5".repeat(40);

const deploy = vi.fn();
const userRows = vi.fn();
const countRows = vi.fn();
const inserts = vi.fn();
const pendingDelta = { value: 0 };

vi.mock("@/lib/launch/clankerDeploy", () => ({ deployClankerToken: (...a: unknown[]) => deploy(...a) }));
vi.mock("@/lib/server/clankerPool", () => ({ readClankerPoolId: vi.fn(async () => null) }));
vi.mock("@/db/schema", () => ({ deployedTokens: {}, users: {} }));
vi.mock("@/db", () => ({
  db: {
    select: (fields?: Record<string, unknown>) => ({
      from: () => ({
        where: () => {
          const q = fields && "total" in fields ? countRows() : userRows();
          return Object.assign(Promise.resolve(q), {
            limit: () => Promise.resolve(q),
            orderBy: () => ({ limit: () => Promise.resolve([{ createdAt: new Date(Date.now() - 60 * 60 * 1000) }]) }),
          });
        },
      }),
    }),
    insert: () => ({
      values: (v: unknown) => {
        inserts(v);
        return Object.assign(Promise.resolve(), { returning: () => Promise.resolve([{ id: "u" }]) });
      },
    }),
  },
}));
vi.mock("viem", async () => {
  const actual = await vi.importActual<typeof import("viem")>("viem");
  return {
    ...actual,
    createPublicClient: () => ({
      getTransactionCount: async ({ blockTag }: { blockTag?: string }) => (blockTag === "pending" ? pendingDelta.value : 0),
      readContract: async ({ functionName }: { functionName: string }) => (functionName === "name" ? "Test Token" : "TEST"),
    }),
    createWalletClient: () => ({}),
  };
});

const body = {
  name: "Test Token",
  symbol: "test",
  creatorWallet: CREATOR,
  tokenURI: "https://earnkit.com/m.json",
  twitter: "https://x.com/maya_builds",
};

async function post(b: unknown, bearer = KEY) {
  const { POST } = await import("../route");
  return POST(
    new Request("https://tokens.fun/api/v1/deploy", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
      body: JSON.stringify(b),
    }) as never,
  );
}

describe("POST /api/v1/deploy", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", KEY);
    vi.stubEnv("DEPLOY_API_KEY", "old-main-key");
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "11".repeat(32));
    vi.stubEnv("EARNKIT_SAFE", SAFE);
    userRows.mockReturnValue([]);
    countRows.mockReturnValue([{ total: 0 }]);
    pendingDelta.value = 0;
    inserts.mockImplementation(() => undefined);
    deploy.mockResolvedValue({ tokenAddress: TOKEN, txHash: TX });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("mints with Safe 60 / creator 40 and records an EarnKit coin on Base", async () => {
    const res = await post(body);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(deploy.mock.calls[0][0].rewards.recipients).toEqual([
      { admin: SAFE, recipient: SAFE, bps: 6000, token: "Paired" },
      { admin: CREATOR, recipient: CREATOR, bps: 4000, token: "Paired" },
    ]);
    expect(deploy.mock.calls[0][0].symbol).toBe("TEST");
    expect(data).toMatchObject({ success: true, tokenAddress: TOKEN, txHash: TX, chainId: 8453 });
    expect(data.urls).toEqual({
      tokensfun: `https://tokens.fun/coin/${TOKEN}`,
      explorer: `https://basescan.org/token/${TOKEN}`,
    });
    expect(data.feeSplit).toMatchObject({ safe: 60, creator: 40 });
    const row = inserts.mock.calls.map(([v]) => v).find((v) => v && "tokenAddress" in v);
    expect(row).toMatchObject({ source: "earnkit", chainId: 8453, creatorTwitterHandle: "maya_builds" });
    expect(row.rewardRecipients.map((r: { bps: number }) => r.bps)).toEqual([6000, 4000]);
  });

  it("refuses the retired main key and a missing key", async () => {
    expect((await post(body, "old-main-key")).status).toBe(401);
    expect((await post(body, "")).status).toBe(401);
    expect(deploy).not.toHaveBeenCalled();
  });

  it("503s with EarnKit's exact strings before any mint", async () => {
    vi.stubEnv("EARNKIT_SAFE", "");
    let res = await post(body);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("EarnKit fee split isn't configured");
    vi.stubEnv("EARNKIT_SAFE", "0x0000000000000000000000000000000000000000");
    expect((await (await post(body)).json()).error).toBe("EarnKit fee split isn't configured");
    vi.stubEnv("EARNKIT_SAFE", SAFE);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "");
    res = await post(body);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("Server configuration error");
    expect(deploy).not.toHaveBeenCalled();
  });

  it("503s when the gas wallet still has a pending tx after 30s", async () => {
    await import("../route");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    pendingDelta.value = 1;
    const p = post(body);
    for (let i = 0; i < 12; i++) await vi.advanceTimersByTimeAsync(3_000);
    const res = await p;
    vi.useRealTimers();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("Pending transactions detected. Try again in a few minutes.");
    expect(deploy).not.toHaveBeenCalled();
  });

  it("launches on Base only", async () => {
    for (const chainId of [4663, 42161, "8453"]) {
      const res = await post({ ...body, chainId });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Unsupported chainId", minted: false });
    }
    expect((await post({ ...body, chainId: 8453 })).status).toBe(200);
  });

  it("refuses a creator that is the Safe, and malformed fields", async () => {
    expect((await post({ ...body, creatorWallet: SAFE.toUpperCase().replace("0X", "0x") })).status).toBe(400);
    expect((await post({ ...body, creatorWallet: "nope" })).status).toBe(400);
    expect((await post({ ...body, tokenURI: "javascript:alert(1)" })).status).toBe(400);
    expect((await post({ ...body, symbol: "WAYTOOLONGSYMBOL" })).status).toBe(400);
    expect(deploy).not.toHaveBeenCalled();
  });

  it("caps 10 EarnKit launches per wallet per rolling day, with retry_after", async () => {
    userRows.mockReturnValue([{ id: "user-1" }]);
    countRows.mockReturnValue([{ total: 10 }]);
    const res = await post(body);
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.minted).toBe(false);
    expect(data.retry_after.seconds).toBeGreaterThan(22 * 3600);
    expect(Number(res.headers.get("Retry-After"))).toBe(data.retry_after.seconds);
    expect(deploy).not.toHaveBeenCalled();
  });

  it("reports a timeout as unknown status (502), never as a failure to retry", async () => {
    deploy.mockRejectedValue(new Error("timeout waiting for receipt"));
    const res = await post(body);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Deployment status unknown");
  });

  it("still answers success when the DB write fails after the mint", async () => {
    inserts.mockImplementation((v: Record<string, unknown>) => {
      if ("tokenAddress" in v) throw new Error("db down");
    });
    const data = await (await post(body)).json();
    expect(data).toMatchObject({ success: true, dbPersisted: false, tokenAddress: TOKEN });
  });
});

describe("handleFromTwitterUrl", () => {
  it("reads the handle from x.com and twitter.com profile URLs only", async () => {
    const { handleFromTwitterUrl } = await import("../route");
    expect(handleFromTwitterUrl("https://x.com/maya_builds")).toBe("maya_builds");
    expect(handleFromTwitterUrl("https://twitter.com/maya/status/1")).toBe("maya");
    expect(handleFromTwitterUrl("https://evil.com/maya")).toBeNull();
    expect(handleFromTwitterUrl("https://x.com/<script>")).toBeNull();
    expect(handleFromTwitterUrl(undefined)).toBeNull();
  });
});
