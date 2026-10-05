import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
vi.mock("../clankerIndexer", () => ({ indexClankerChain: vi.fn() }));
vi.mock("../reconcile", () => ({ reconcileChain: vi.fn() }));
import { runFeeIndex } from "../run";
import { indexClankerChain } from "../clankerIndexer";
import { reconcileChain } from "../reconcile";
import { CLANKER_FEE_CHAINS } from "../config";
import type { FeeStore } from "../store";

const store = {
  listClankerLockers: async () => [],
  listUnpricedKeys: async () => [],
  applyPrices: async () => 0,
  refreshTokenFeeCache: async () => 3,
} as unknown as FeeStore;
const fetchFn = vi.fn();
const clientFor = () => ({}) as never;

describe("runFeeIndex", () => {
  const original = process.env.ADMIN_WALLET_ADDRESS;
  beforeEach(() => {
    process.env.ADMIN_WALLET_ADDRESS = "0x" + "ab".repeat(20);
    vi.mocked(indexClankerChain).mockReset();
    vi.mocked(reconcileChain).mockReset();
  });
  afterEach(() => {
    if (original === undefined) delete process.env.ADMIN_WALLET_ADDRESS;
    else process.env.ADMIN_WALLET_ADDRESS = original;
  });

  it("marks the run failed when one chain throws, but still runs the other chains", async () => {
    const failing = CLANKER_FEE_CHAINS[1].chainId;
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => {
      if (cfg.chainId === failing) throw new Error("boom");
      return { chainId: cfg.chainId, from: null, head: BigInt(100), events: 0, deposits: 0, claims: 0 };
    });
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });

    const report = await runFeeIndex({ store, clientFor, fetchFn });

    expect(report.ok).toBe(false);
    expect(report.chains).toHaveLength(CLANKER_FEE_CHAINS.length);
    const bad = report.chains.find((c) => c.chainId === failing);
    expect(bad).toMatchObject({ ok: false, error: "boom" });
    for (const c of report.chains.filter((c) => c.chainId !== failing)) expect(c.ok).toBe(true);
    expect(indexClankerChain).toHaveBeenCalledTimes(CLANKER_FEE_CHAINS.length);
    expect(reconcileChain).toHaveBeenCalledTimes(CLANKER_FEE_CHAINS.length - 1);
    expect(report.tokenCache).toBe(3);
  });

  it("reports a reconcile failure as a chain failure", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockRejectedValue(new Error("mismatch"));
    const report = await runFeeIndex({ store, clientFor, fetchFn });
    expect(report.ok).toBe(false);
    expect(report.chains.every((c) => !c.ok && c.error === "mismatch")).toBe(true);
  });

  it("passes reconcileChain the head the indexer returned", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1000 + cfg.chainId), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 2 });

    const report = await runFeeIndex({ store, clientFor, fetchFn });

    expect(report.ok).toBe(true);
    for (const cfg of CLANKER_FEE_CHAINS) {
      expect(reconcileChain).toHaveBeenCalledWith(expect.anything(), cfg, store, BigInt(1000 + cfg.chainId));
    }
  });

  it("records a price-pass or token-cache throw without discarding chain results", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });
    const broken = {
      listClankerLockers: async () => [],
      listUnpricedKeys: async () => [],
      applyPrices: async () => { throw new Error("apply failed"); },
      refreshTokenFeeCache: async () => { throw new Error("cache failed"); },
    } as unknown as FeeStore;

    const report = await runFeeIndex({ store: broken, clientFor, fetchFn });

    expect(report.ok).toBe(false);
    expect(report.chains).toHaveLength(CLANKER_FEE_CHAINS.length);
    expect(report.chains.every((c) => c.ok)).toBe(true);
    expect(report.pricesError).toBe("apply failed");
    expect(report.tokenCacheError).toBe("cache failed");
  });

  it("records a coverage gap, fails the run, and still indexes the configured chains", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });
    const unknownLocker = "0x" + "77".repeat(20);
    const gapped = { ...store, listClankerLockers: async () => [{ chainId: 8453, locker: unknownLocker }] } as unknown as FeeStore;

    const report = await runFeeIndex({ store: gapped, clientFor, fetchFn });

    expect(report.ok).toBe(false);
    expect(report.coverageError).toMatch(unknownLocker);
    expect(report.chains.every((c) => c.ok)).toBe(true);
    expect(indexClankerChain).toHaveBeenCalledTimes(CLANKER_FEE_CHAINS.length);
  });

  it("passes every platform wallet (primary + PLATFORM_WALLETS_EXTRA) to the indexer", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });
    process.env.PLATFORM_WALLETS_EXTRA = "0x" + "CD".repeat(20);
    try {
      await runFeeIndex({ store, clientFor, fetchFn });
    } finally {
      delete process.env.PLATFORM_WALLETS_EXTRA;
    }
    expect(vi.mocked(indexClankerChain).mock.calls[0][3]).toEqual(["0x" + "ab".repeat(20), "0x" + "cd".repeat(20)]);
  });

  it("passes EARNKIT_SAFE to the indexer when set, and null when unset", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });

    await runFeeIndex({ store, clientFor, fetchFn });
    expect(vi.mocked(indexClankerChain).mock.calls[0][4]).toBeNull();

    vi.mocked(indexClankerChain).mockClear();
    process.env.EARNKIT_SAFE = "0xc8A889577446153e28D42254B75238Ae31EC7D57";
    try {
      await runFeeIndex({ store, clientFor, fetchFn });
    } finally {
      delete process.env.EARNKIT_SAFE;
    }
    expect(vi.mocked(indexClankerChain).mock.calls[0][4]).toBe("0xc8a889577446153e28d42254b75238ae31ec7d57");
  });

  it("an invalid EARNKIT_SAFE never stops the revenue index: reported, and the chains index without it", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.EARNKIT_SAFE = "0xnot-an-address";
    try {
      const report = await runFeeIndex({ store, clientFor, fetchFn });
      expect(report.ok).toBe(false);
      expect(report.earnkitSafeError).toMatch(/EARNKIT_SAFE/);
      expect(indexClankerChain).toHaveBeenCalledTimes(CLANKER_FEE_CHAINS.length);
      expect(vi.mocked(indexClankerChain).mock.calls[0][4]).toBeNull();
      expect(report.chains.every((c) => c.ok)).toBe(true);
    } finally {
      delete process.env.EARNKIT_SAFE;
      err.mockRestore();
    }
  });

  it("default client fails fast, naming the env var, when a chain's RPC URL is unset", async () => {
    vi.mocked(indexClankerChain).mockImplementation(async (_c, cfg) => ({ chainId: cfg.chainId, from: null, head: BigInt(1), events: 0, deposits: 0, claims: 0 }));
    vi.mocked(reconcileChain).mockResolvedValue({ checked: 1 });
    const names = ["BASE_RPC_URL", "ROBINHOOD_RPC_URL", "ARBITRUM_RPC_URL"] as const;
    const saved = Object.fromEntries(names.map((n) => [n, process.env[n]]));
    for (const n of names) delete process.env[n];
    process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";
    try {
      const report = await runFeeIndex({ store, fetchFn });
      expect(report.ok).toBe(false);
      expect(report.chains.find((c) => c.chainId === 8453)).toMatchObject({ ok: false, error: expect.stringMatching(/BASE_RPC_URL/) });
      expect(report.chains.find((c) => c.chainId === 42161)).toMatchObject({ ok: false, error: expect.stringMatching(/ARBITRUM_RPC_URL/) });
      expect(report.chains.find((c) => c.chainId === 4663)).toMatchObject({ ok: true });
      expect(indexClankerChain).toHaveBeenCalledTimes(1);
    } finally {
      for (const n of names) { if (saved[n] === undefined) delete process.env[n]; else process.env[n] = saved[n]; }
    }
  });
});
