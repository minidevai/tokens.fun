import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { pricePass } from "../pricePass";
import type { FeeStore } from "../store";

function store(keys: Array<{ chainId: number; token: string; day: string }>, cached: Record<string, { price: number | null; fetchedAt: Date }> = {}) {
  const upserts: unknown[] = [];
  const s = {
    listUnpricedKeys: vi.fn(async () => keys),
    getPrice: async (c: number, t: string, d: string) => cached[`${c}:${t}:${d}`],
    upsertPrice: async (...a: unknown[]) => { upserts.push(a); },
    applyPrices: async () => 7,
  } as unknown as FeeStore;
  return { s, upserts };
}

describe("pricePass", () => {
  it("fetches missing prices, records nulls, and applies", async () => {
    const { s, upserts } = store([{ chainId: 8453, token: "0xw", day: "2026-09-01" }, { chainId: 8453, token: "0xsmall", day: "2026-09-01" }]);
    const fetchFn = vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => ({ coins: url.includes("0xw") ? { "base:0xw": { price: 2000 } } : {} }) }));
    const r = await pricePass(s, fetchFn);
    expect(r).toEqual({ fetched: 2, unpricedKeys: 1, applied: 7 });
    expect(upserts).toEqual([[8453, "0xw", "2026-09-01", 2000, "defillama"], [8453, "0xsmall", "2026-09-01", null, "defillama"]]);
  });

  it("does not re-ask DefiLlama within the retry window for a known-null price", async () => {
    const { s } = store([{ chainId: 8453, token: "0xsmall", day: "2026-09-01" }], { "8453:0xsmall:2026-09-01": { price: null, fetchedAt: new Date() } });
    const fetchFn = vi.fn();
    const r = await pricePass(s, fetchFn as never);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(r.unpricedKeys).toBe(1);
  });

  it("leaves rows unpriced (no upsert) when DefiLlama errors, so they retry next run", async () => {
    const { s, upserts } = store([{ chainId: 8453, token: "0xw", day: "2026-09-01" }]);
    const fetchFn = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await pricePass(s, fetchFn);
      expect(upserts).toEqual([]);
      expect(r.unpricedKeys).toBe(1);
      expect(errSpy).toHaveBeenCalledTimes(1);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("propagates a store error from upsertPrice", async () => {
    const { s } = store([{ chainId: 8453, token: "0xw", day: "2026-09-01" }]);
    (s as unknown as { upsertPrice: () => Promise<void> }).upsertPrice = async () => { throw new Error("db down"); };
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "base:0xw": { price: 1 } } }) }));
    await expect(pricePass(s, fetchFn)).rejects.toThrow("db down");
  });

  it("prices only indexed chains: retired Robinhood and Arbitrum keys never reach DefiLlama", async () => {
    const { s, upserts } = store([
      { chainId: 4663, token: "0xr", day: "2026-09-01" },
      { chainId: 42161, token: "0xa", day: "2026-09-01" },
      { chainId: 8453, token: "0xw", day: "2026-09-01" },
    ]);
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "base:0xw": { price: 2000 } } }) }));
    const r = await pricePass(s, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(upserts).toEqual([[8453, "0xw", "2026-09-01", 2000, "defillama"]]);
    expect(r).toEqual({ fetched: 1, unpricedKeys: 0, applied: 7 });
    expect((s.listUnpricedKeys as unknown as ReturnType<typeof vi.fn>).mock.calls[0]).toEqual([500, [8453]]);
  });
});
