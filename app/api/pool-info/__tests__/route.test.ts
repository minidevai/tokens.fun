/**
 * /api/pool-info is a PUBLIC, CORS-open endpoint that external DEX aggregators
 * read to rebuild the Uniswap v4 pool key they trade against. It builds that key
 * from the stored `paired_token` column, so it must refuse to serve a key for a
 * numeraire that is not on the allow-list — otherwise a row poisoned before the
 * save-deployment gate existed keeps steering buyers at an attacker's pool.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NVDA_ROBINHOOD, WETH_BASE } from "@/lib/launch/numeraires";

const mockDbSelect = vi.fn();

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockDbSelect(),
        }),
      }),
    }),
  },
}));

vi.mock("@/db/schema", () => ({
  deployedTokens: { tokenAddress: "token_address" },
}));

const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const TOKEN = "0x" + "a".repeat(40);
const HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";

function row(overrides: Record<string, unknown> = {}) {
  return {
    tokenAddress: TOKEN,
    name: "Test",
    symbol: "TEST",
    chainId: 8453,
    protocol: "clanker",
    poolId: null,
    poolHook: HOOK,
    locker: null,
    feeType: "dynamic",
    feeConfig: null,
    tokenAdmin: TOKEN,
    pairedToken: WETH_BASE,
    ...overrides,
  };
}

async function get(token = TOKEN) {
  const { GET } = await import("../route");
  const { NextRequest } = await import("next/server");
  return GET(new NextRequest(`https://tokens.fun/api/pool-info?token=${token}`) as any);
}

describe("GET /api/pool-info — numeraire allow-list", () => {
  beforeEach(() => vi.clearAllMocks());

  it("serves a WETH pool key unchanged", async () => {
    mockDbSelect.mockResolvedValue([row()]);
    const res = await get();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pairedToken).toBe(WETH_BASE);
    expect(data.pair).toBe("WETH");
    expect(data.poolKey.currency0).toBeTruthy();
    expect(data.poolId).toBeTruthy();
  });

  it("defaults a legacy row with a null paired_token to WETH", async () => {
    mockDbSelect.mockResolvedValue([row({ pairedToken: null })]);
    const res = await get();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pairedToken).toBe(WETH_BASE);
  });

  it("serves a MINI pool key and labels the pair MINI, not WETH", async () => {
    mockDbSelect.mockResolvedValue([row({ chainId: 4663, pairedToken: NVDA_ROBINHOOD })]);
    const res = await get();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pairedToken).toBe(NVDA_ROBINHOOD);
    expect(data.pair).toBe("NVDA");
    // Uniswap v4 currency ordering still applies.
    expect([data.poolKey.currency0, data.poolKey.currency1].sort()).toEqual(
      [TOKEN.toLowerCase(), NVDA_ROBINHOOD].sort(),
    );
  });

  it("REFUSES to serve a pool key for a non-allow-listed numeraire (poisoned row)", async () => {
    mockDbSelect.mockResolvedValue([row({ pairedToken: USDC_BASE })]);
    const res = await get();
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toMatch(/allow-list/i);
    expect(data.poolKey).toBeUndefined();
    expect(data.poolId).toBeUndefined();
  });

  it("REFUSES a numeraire that is allow-listed on another chain (per-chain scoping)", async () => {
    mockDbSelect.mockResolvedValue([row({ chainId: 42161, pairedToken: NVDA_ROBINHOOD })]);
    const res = await get();
    expect(res.status).toBe(409);
  });

  it("still 404s an unknown token", async () => {
    mockDbSelect.mockResolvedValue([]);
    const res = await get();
    expect(res.status).toBe(404);
  });
});
