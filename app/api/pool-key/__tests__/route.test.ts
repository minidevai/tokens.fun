/**
 * /api/pool-key is the sibling of /api/pool-info and the more dangerous of the
 * two: its response is documented as "pass this directly to the Universal
 * Router". It builds the pool key from the stored `paired_token` column, so it
 * must refuse to serve a key derived from a numeraire that is not on the
 * allow-list — exactly like /api/pool-info.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NVDA_ROBINHOOD, WETH_BASE } from "@/lib/launch/numeraires";

const mockDbSelect = vi.fn();

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: () => mockDbSelect() }),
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
    decimals: 18,
    chainId: 8453,
    protocol: "clanker",
    poolId: "0x" + "f".repeat(64),
    poolHook: HOOK,
    feeType: "dynamic",
    feeConfig: null,
    pairedToken: WETH_BASE,
    ...overrides,
  };
}

async function get() {
  const { GET } = await import("../route");
  const { NextRequest } = await import("next/server");
  return GET(new NextRequest(`https://tokens.fun/api/pool-key?token=${TOKEN}`) as any);
}

describe("GET /api/pool-key — numeraire allow-list", () => {
  beforeEach(() => vi.clearAllMocks());

  it("serves a WETH pool key unchanged", async () => {
    mockDbSelect.mockResolvedValue([row()]);
    const res = await get();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pairedToken).toBe(WETH_BASE);
    expect(data.poolKey.currency0).toBeTruthy();
  });

  it("defaults a legacy row with a null paired_token to WETH", async () => {
    mockDbSelect.mockResolvedValue([row({ pairedToken: null })]);
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).pairedToken).toBe(WETH_BASE);
  });

  it("serves a MINI pool key", async () => {
    mockDbSelect.mockResolvedValue([row({ chainId: 4663, pairedToken: NVDA_ROBINHOOD })]);
    const res = await get();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pairedToken).toBe(NVDA_ROBINHOOD);
    expect([data.poolKey.currency0, data.poolKey.currency1].map((c: string) => c.toLowerCase()).sort())
      .toEqual([TOKEN.toLowerCase(), NVDA_ROBINHOOD].sort());
  });

  it("REFUSES to serve a routable pool key for a non-allow-listed numeraire", async () => {
    mockDbSelect.mockResolvedValue([row({ pairedToken: USDC_BASE })]);
    const res = await get();
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toMatch(/allow-list/i);
    expect(data.poolKey).toBeUndefined();
  });

  it("REFUSES a numeraire allow-listed only on another chain (per-chain scoping)", async () => {
    mockDbSelect.mockResolvedValue([row({ chainId: 42161, pairedToken: NVDA_ROBINHOOD })]);
    const res = await get();
    expect(res.status).toBe(409);
  });
});
