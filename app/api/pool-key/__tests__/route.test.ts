/**
 * /api/pool-key is the sibling of /api/pool-info and the more dangerous of the
 * two: its response is documented as "pass this directly to the Universal
 * Router". It builds the pool key from the stored `paired_token` column, so it
 * must refuse to serve a key derived from a numeraire that is not on the
 * allow-list — exactly like /api/pool-info.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NVDA_ROBINHOOD, USDG_ROBINHOOD, WETH_BASE, WETH_ROBINHOOD } from "@/lib/launch/numeraires";

const mockDbSelect = vi.fn();

/* Case-SENSITIVE, like the real column. A mock that ignores the predicate
   cannot model this, and the assertions below would pass with the bug present. */
const capturedLookup: unknown[] = [];
vi.mock("drizzle-orm", async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return {
    ...actual,
    eq: (col: unknown, val: unknown) => {
      capturedLookup.push(val);
      return { col, val };
    },
  };
});

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (predicate: any) => ({
          limit: () => mockDbSelect(predicate?.val),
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

/**
 * The response is documented as "pass this directly to the Universal Router",
 * it is unauthenticated with `Access-Control-Allow-Origin: *`, and it carries
 * `token.decimals` for the launched side while naming the paired side by bare
 * address only.
 *
 * Every numeraire that ever appeared in that field was 18 decimals, so an
 * integrator has never been punished for assuming it — or for mirroring the
 * `token.decimals` sitting right beside it. USDG is 6. An external site that
 * assumes 18 and asks for `1e18` raw has just requested a TRILLION USDG.
 *
 * So the paired side must state its own decimals, and the bare `pairedToken`
 * field must survive alongside it so existing consumers do not break.
 */
describe("GET /api/pool-key — paired token decimals", () => {
  beforeEach(() => vi.clearAllMocks());

  it("states USDG's SIX decimals for a USDG-paired coin", async () => {
    mockDbSelect.mockResolvedValue([
      row({ chainId: 4663, pairedToken: USDG_ROBINHOOD, poolHook: HOOK }),
    ]);
    const data = await (await get()).json();

    expect(data.pairedTokenInfo).toEqual({
      address: USDG_ROBINHOOD,
      symbol: "USDG",
      decimals: 6,
    });
  });

  it("does NOT let an integrator infer the paired decimals from token.decimals", async () => {
    mockDbSelect.mockResolvedValue([
      row({ chainId: 4663, pairedToken: USDG_ROBINHOOD, poolHook: HOOK }),
    ]);
    const data = await (await get()).json();

    // The launched coin is 18; the numeraire is 6. Reading across is the bug.
    expect(data.token.decimals).toBe(18);
    expect(data.pairedTokenInfo.decimals).toBe(6);
  });

  it("keeps the bare pairedToken field so existing consumers do not break", async () => {
    mockDbSelect.mockResolvedValue([
      row({ chainId: 4663, pairedToken: USDG_ROBINHOOD, poolHook: HOOK }),
    ]);
    const data = await (await get()).json();

    expect(data.pairedToken).toBe(USDG_ROBINHOOD);
    expect(data.pairedTokenInfo.address).toBe(data.pairedToken);
  });

  it("states 18 decimals for a WETH-paired coin", async () => {
    mockDbSelect.mockResolvedValue([row()]);
    const data = await (await get()).json();

    expect(data.pairedTokenInfo).toEqual({
      address: WETH_BASE,
      symbol: "WETH",
      decimals: 18,
    });
  });

  it("states 18 for an equity-paired coin, so the field is not USDG-specific", async () => {
    mockDbSelect.mockResolvedValue([
      row({ chainId: 4663, pairedToken: NVDA_ROBINHOOD, poolHook: HOOK }),
    ]);
    const data = await (await get()).json();

    expect(data.pairedTokenInfo).toEqual({
      address: NVDA_ROBINHOOD,
      symbol: "NVDA",
      decimals: 18,
    });
  });

  it("describes a legacy null paired_token as that chain's WETH", async () => {
    mockDbSelect.mockResolvedValue([
      row({ chainId: 4663, pairedToken: null, poolHook: HOOK }),
    ]);
    const data = await (await get()).json();

    expect(data.pairedTokenInfo.address).toBe(WETH_ROBINHOOD.toLowerCase());
    expect(data.pairedTokenInfo.decimals).toBe(18);
  });
});

/**
 * Addresses must resolve regardless of casing.
 *
 * The row is stored lower-cased, and the lookup passed the client's raw
 * `?token=` straight into `eq(...)`. Every explorer, every wallet, and viem's
 * own `getAddress()` emit the EIP-55 checksummed form — so the obvious call
 * returned `{"error":"Token not found"}` while the same address lower-cased
 * worked. Reproduced against production.
 *
 * This is the public integrator endpoint whose own comments describe it as
 * "pass this directly to the Universal Router", so a 404 on the standard
 * address form is the difference between an integration working and not.
 *
 * Its sibling /api/pool-info already got this right with LOWER() = LOWER().
 */
describe("GET /api/pool-key — address casing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedLookup.length = 0;
  });

  it("resolves a CHECKSUMMED address, the form every wallet emits", async () => {
    mockDbSelect.mockImplementation((queried: string) =>
      queried === TOKEN.toLowerCase() ? [row()] : [],
    );
    const { GET } = await import("../route");
    const { NextRequest } = await import("next/server");
    const checksummed = "0xA" + TOKEN.slice(3); // force a non-lowercase char
    const res = await GET(
      new NextRequest(`https://tokens.fun/api/pool-key?token=${checksummed}`) as any,
    );
    expect(res.status).toBe(200);
  });

  it("queries the table with a lower-cased address", async () => {
    mockDbSelect.mockImplementation((queried: string) =>
      queried === TOKEN.toLowerCase() ? [row()] : [],
    );
    const { GET } = await import("../route");
    const { NextRequest } = await import("next/server");
    await GET(new NextRequest(`https://tokens.fun/api/pool-key?token=${TOKEN.toUpperCase().replace("0X", "0x")}`) as any);
    expect(capturedLookup).toContain(TOKEN.toLowerCase());
  });

  it("still resolves an already-lower-case address", async () => {
    mockDbSelect.mockImplementation((queried: string) =>
      queried === TOKEN.toLowerCase() ? [row()] : [],
    );
    const { GET } = await import("../route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest(`https://tokens.fun/api/pool-key?token=${TOKEN.toLowerCase()}`) as any);
    expect(res.status).toBe(200);
  });

  /** The returned key must be canonical, not an echo of however the caller typed it. */
  it("returns the stored address in the pool key, not the caller's casing", async () => {
    mockDbSelect.mockImplementation((queried: string) =>
      queried === TOKEN.toLowerCase() ? [row()] : [],
    );
    const { GET } = await import("../route");
    const { NextRequest } = await import("next/server");
    const checksummed = "0xA" + TOKEN.slice(3);
    const data = await (
      await GET(new NextRequest(`https://tokens.fun/api/pool-key?token=${checksummed}`) as any)
    ).json();
    const currencies = [data.poolKey.currency0, data.poolKey.currency1];
    expect(currencies.every((c: string) => c === c.toLowerCase())).toBe(true);
  });

  it("still 404s an address that genuinely is not stored", async () => {
    mockDbSelect.mockImplementation(() => []);
    const { GET } = await import("../route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest(`https://tokens.fun/api/pool-key?token=0x${"9".repeat(40)}`) as any);
    expect(res.status).toBe(404);
  });
});
