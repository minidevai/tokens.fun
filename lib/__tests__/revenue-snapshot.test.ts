import { describe, expect, it, beforeEach, vi } from "vitest";

import { NVDA_ROBINHOOD, WETH_BASE } from "@/lib/launch/numeraires";

const ETH_USD = 1883;
const MINI_USD = 0.0000013;
const TOKEN_USD = 0.5;

/** The row `getRevenueSnapshot` reads. Overridable per test. */
let row: Record<string, unknown>;

/** Captured `.set()` payloads from db.update(...). */
const updateSets: Record<string, unknown>[] = [];

vi.mock("@/db", () => ({
  db: {
    update: () => ({
      set: (v: Record<string, unknown>) => {
        updateSets.push(v);
        return { where: async () => undefined };
      },
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (row ? [row] : []),
        }),
      }),
    }),
  },
}));

// Keep the real fee-side mapping (it is part of what we are asserting); stub only
// the RPC-backed reads.
const getCollectedPoolFeesMock = vi.fn();
vi.mock("@/lib/doppler-fee-revenue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/doppler-fee-revenue")>();
  return {
    ...actual,
    getCollectedPoolFees: (...args: unknown[]) => getCollectedPoolFeesMock(...args),
    simulatePendingPoolFees: vi.fn(async () => ({
      fees0Raw: "0",
      fees1Raw: "0",
      contractAddress: null,
    })),
    getGrossPendingPoolFees: vi.fn(async () => ({
      fees0Raw: "0",
      fees1Raw: "0",
      beneficiaryFees0Raw: "0",
      beneficiaryFees1Raw: "0",
      airlockOwnerFees0Raw: "0",
      airlockOwnerFees1Raw: "0",
      contractAddress: null,
    })),
  };
});

const quoteNumeraire = vi.fn();
vi.mock("@/lib/launch/numerairePrice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/launch/numerairePrice")>();
  return { ...actual, quoteNumeraire: (...args: unknown[]) => quoteNumeraire(...args) };
});

import { getRevenueSnapshot } from "@/lib/revenue-snapshot";

const TOKEN_BELOW = "0x1000000000000000000000000000000000000000"; // sorts before WETH and MINI

function makeRow(over: Record<string, unknown> = {}) {
  return {
    tokenAddress: TOKEN_BELOW,
    id: "row-1",
    pairedToken: WETH_BASE,
    chainId: 8453,
    poolId: "0x" + "ab".repeat(32),
    blockNumber: null,
    poolHook: null,
    locker: null,
    feeType: "dynamic",
    tokenAdmin: null,
    cachedPriceUsd: String(TOKEN_USD),
    // token is currency0 => fees0 is the token side, fees1 the numeraire side
    dopplerCollectedFees0Raw: "3000000000000000000", // 3 tokens
    dopplerCollectedFees1Raw: "2000000000000000000", // 2 numeraire units
    dopplerCollectedRevenueUsd: null,
    dopplerCollectCount: 4,
    dopplerLastCollectedAt: new Date(),
    dopplerFeeLastFetchedAt: new Date(), // fresh => no refresh RPC
    ...over,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  quoteNumeraire.mockReset();
  getCollectedPoolFeesMock.mockReset();
  updateSets.length = 0;
  row = makeRow();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ ethereum: { usd: ETH_USD } }),
    })),
  );
});

describe("getRevenueSnapshot — WETH-paired regression (must be identical to today)", () => {
  it("values the numeraire side at exactly the ETH price", async () => {
    quoteNumeraire.mockResolvedValue({
      address: WETH_BASE,
      symbol: "WETH",
      decimals: 18,
      ethPerUnit: 1,
      usdPerUnit: ETH_USD,
      method: "native-eth",
      samples: 0,
    });

    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(snap).not.toBeNull();
    expect(snap!.collected.tokenUsd).toBeCloseTo(3 * TOKEN_USD, 9);
    expect(snap!.collected.wethUsd).toBeCloseTo(2 * ETH_USD, 9);
    expect(snap!.collected.revenueUsd).toBeCloseTo(3 * TOKEN_USD + 2 * ETH_USD, 9);
    // Legacy field names still present for existing API consumers.
    expect(snap!.collected.wethFeesRaw).toBe("2000000000000000000");
    expect(snap!.prices.ethUsd).toBe(ETH_USD);
  });

  it("resolves the WETH numeraire from the row's chain + pairedToken", async () => {
    quoteNumeraire.mockResolvedValue({
      address: WETH_BASE,
      symbol: "WETH",
      decimals: 18,
      ethPerUnit: 1,
      usdPerUnit: ETH_USD,
      method: "native-eth",
      samples: 0,
    });

    await getRevenueSnapshot(TOKEN_BELOW);

    expect(quoteNumeraire).toHaveBeenCalledTimes(1);
    const [numeraire] = quoteNumeraire.mock.calls[0];
    expect(numeraire).toMatchObject({ symbol: "WETH", decimals: 18, chainId: 8453 });
  });

  it("exposes numeraire-neutral aliases alongside the weth* fields", async () => {
    quoteNumeraire.mockResolvedValue({
      address: WETH_BASE,
      symbol: "WETH",
      decimals: 18,
      ethPerUnit: 1,
      usdPerUnit: ETH_USD,
      method: "native-eth",
      samples: 0,
    });

    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(snap!.collected.numeraireFeesRaw).toBe(snap!.collected.wethFeesRaw);
    expect(snap!.collected.numeraireUsd).toBe(snap!.collected.wethUsd);
    expect(snap!.prices.numeraire).toMatchObject({ symbol: "WETH", decimals: 18 });
  });
});

describe("getRevenueSnapshot — MINI-paired", () => {
  beforeEach(() => {
    // token 0x10.. sorts before MINI => token is still currency0.
    row = makeRow({ chainId: 4663, pairedToken: NVDA_ROBINHOOD });
    quoteNumeraire.mockResolvedValue({
      address: NVDA_ROBINHOOD,
      symbol: "NVDA",
      decimals: 18,
      ethPerUnit: MINI_USD / ETH_USD,
      usdPerUnit: MINI_USD,
      method: "v4-twap",
      samples: 6,
    });
  });

  it("does NOT value MINI at the ETH price (the ~1.4-billion-times bug)", async () => {
    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(snap!.collected.numeraireUsd).toBeCloseTo(2 * MINI_USD, 12);
    const wrong = 2 * ETH_USD;
    expect(wrong / snap!.collected.numeraireUsd!).toBeGreaterThan(1e8);
  });

  it("reports the numeraire it actually used", async () => {
    const snap = await getRevenueSnapshot(TOKEN_BELOW);
    expect(snap!.prices.numeraire).toMatchObject({
      symbol: "NVDA",
      address: NVDA_ROBINHOOD,
      decimals: 18,
      usdPerUnit: MINI_USD,
    });
    const [numeraire] = quoteNumeraire.mock.calls[0];
    expect(numeraire).toMatchObject({ symbol: "NVDA" });
  });

  it("still values the token side at the token price", async () => {
    const snap = await getRevenueSnapshot(TOKEN_BELOW);
    expect(snap!.collected.tokenUsd).toBeCloseTo(3 * TOKEN_USD, 9);
  });
});

describe("getRevenueSnapshot — ETH price sourcing", () => {
  it("falls back to Coinbase when CoinGecko is down (same two sources as the cron)", async () => {
    // Without a second source, one CoinGecko blip makes every WETH pool
    // unpriceable — which now means revenueUsd: null, not a quiet $0.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("coingecko")) return { ok: false, json: async () => ({}) };
        return { ok: true, json: async () => ({ data: { amount: "1900.5" } }) };
      }),
    );
    quoteNumeraire.mockImplementation(async (_n: unknown, opts: { ethPriceUsd: number }) => ({
      address: WETH_BASE,
      symbol: "WETH",
      decimals: 18,
      ethPerUnit: 1,
      usdPerUnit: opts.ethPriceUsd,
      method: "native-eth",
      samples: 0,
    }));

    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(snap!.prices.ethUsd).toBe(1900.5);
    expect(snap!.collected.numeraireUsd).toBeCloseTo(2 * 1900.5, 6);
  });
});

describe("getRevenueSnapshot — fail closed", () => {
  it("reports null (not an ETH-priced number) when the numeraire price is unavailable", async () => {
    row = makeRow({ chainId: 4663, pairedToken: NVDA_ROBINHOOD });
    quoteNumeraire.mockResolvedValue(null);

    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(snap!.collected.numeraireUsd).toBeNull();
    expect(snap!.collected.revenueUsd).toBeNull();
    expect(snap!.prices.numeraire?.priceUnavailable).toBe(true);
    // The raw fees are facts and are still reported.
    expect(snap!.collected.numeraireFeesRaw).toBe("2000000000000000000");
    // The token side is still known.
    expect(snap!.collected.tokenUsd).toBeCloseTo(3 * TOKEN_USD, 9);
  });

  it("does not quote, and reports unavailable, for a numeraire that is not allow-listed", async () => {
    row = makeRow({ pairedToken: "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef" });

    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(quoteNumeraire).not.toHaveBeenCalled();
    expect(snap!.collected.numeraireUsd).toBeNull();
    expect(snap!.collected.revenueUsd).toBeNull();
    expect(snap!.prices.numeraire?.priceUnavailable).toBe(true);
  });

  it("returns $0 (not null) for a pool with zero numeraire fees and no price", async () => {
    row = makeRow({
      pairedToken: NVDA_ROBINHOOD,
      dopplerCollectedFees1Raw: "0",
    });
    quoteNumeraire.mockResolvedValue(null);

    const snap = await getRevenueSnapshot(TOKEN_BELOW);

    expect(snap!.collected.numeraireUsd).toBe(0);
    expect(snap!.collected.revenueUsd).toBeCloseTo(3 * TOKEN_USD, 9);
  });

  it("returns null for an unknown token address", async () => {
    row = undefined as never;
    expect(await getRevenueSnapshot(TOKEN_BELOW)).toBeNull();
  });
});

describe("getRevenueSnapshot — collect cache write-back", () => {
  it("caches ONLY raw chain-fact columns (no USD/revenue column) when the cache is stale", async () => {
    row = makeRow({ dopplerFeeLastFetchedAt: new Date(0) });
    quoteNumeraire.mockResolvedValue({
      address: WETH_BASE, symbol: "WETH", decimals: 18, ethPerUnit: 1,
      usdPerUnit: ETH_USD, method: "native-eth", samples: 0,
    });
    const lastCollectAt = new Date("2026-01-01T00:00:00Z");
    getCollectedPoolFeesMock.mockResolvedValue({
      collectedFees0Raw: "5",
      collectedFees1Raw: "6",
      collectCount: 2,
      lastCollectAt,
    });

    await getRevenueSnapshot(TOKEN_BELOW);

    expect(updateSets).toHaveLength(1);
    const set = updateSets[0];
    expect(Object.keys(set).sort()).toEqual([
      "dopplerCollectCount",
      "dopplerCollectedFees0Raw",
      "dopplerCollectedFees1Raw",
      "dopplerFeeLastFetchedAt",
      "dopplerLastCollectedAt",
    ]);
    expect(set).toMatchObject({
      dopplerCollectedFees0Raw: "5",
      dopplerCollectedFees1Raw: "6",
      dopplerCollectCount: 2,
      dopplerLastCollectedAt: lastCollectAt,
    });
    expect(set.dopplerFeeLastFetchedAt).toBeInstanceOf(Date);
  });

  it("does not rescan or write when the cache is fresh", async () => {
    quoteNumeraire.mockResolvedValue(null);
    await getRevenueSnapshot(TOKEN_BELOW);
    expect(getCollectedPoolFeesMock).not.toHaveBeenCalled();
    expect(updateSets).toHaveLength(0);
  });
});
