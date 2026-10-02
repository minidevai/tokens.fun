import { describe, it, expect, vi } from "vitest";
import { dayNoonUnix, fetchDailyPrice, usdAtEarn } from "../pricing";

describe("pricing", () => {
  it("uses 12:00 UTC of the day", () => {
    expect(dayNoonUnix("2026-09-01")).toBe(Date.UTC(2026, 8, 1, 12) / 1000);
  });

  it("calls DefiLlama historical with searchWidth and returns the price", async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "base:0x4200000000000000000000000000000000000006": { price: 2500.5 } } }) }));
    const p = await fetchDailyPrice(f, "base", "0x4200000000000000000000000000000000000006", "2026-09-01");
    expect(p).toBe(2500.5);
    expect(f).toHaveBeenCalledWith(`https://coins.llama.fi/prices/historical/${Date.UTC(2026, 8, 1, 12) / 1000}/base:0x4200000000000000000000000000000000000006?searchWidth=12h`);
  });

  it("returns null (never 0) when no price exists", async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: {} }) }));
    expect(await fetchDailyPrice(f, "base", "0xabc", "2026-09-01")).toBeNull();
    const z = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "base:0xabc": { price: 0 } } }) }));
    expect(await fetchDailyPrice(z, "base", "0xabc", "2026-09-01")).toBeNull();
  });

  it("throws on HTTP errors so the run retries later instead of recording 'no price'", async () => {
    const f = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
    await expect(fetchDailyPrice(f, "base", "0xabc", "2026-09-01")).rejects.toThrow(/429/);
  });

  it("converts raw amounts with decimals", () => {
    expect(usdAtEarn(BigInt("1500000000000000000"), 18, 2000)).toBeCloseTo(3000, 6);
    expect(usdAtEarn(BigInt("2500000"), 6, 1)).toBeCloseTo(2.5, 9);
  });
});
