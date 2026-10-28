import { describe, expect, it, vi } from "vitest";
import { fetchBuilderTokens, fetchMarket, sortRows, type Row } from "../leaderboard";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const tok = (o: Record<string, unknown> = {}) => ({
  coin: A, symbol: "AAA", handle: "a", name: "A", photo: "https://x.io/a.png",
  shipping: 3, streak: 1, page: "https://earnkit.com/a", ...o,
});

describe("leaderboard data", () => {
  it("(a) merges EarnKit and DexScreener by lowercase address, best-liquidity pair", async () => {
    const tokens = await fetchBuilderTokens((() => json([tok()])) as typeof fetch);
    const market = await fetchMarket([A], (() =>
      json([
        { baseToken: { address: A.toUpperCase().replace("0X", "0x") }, priceChange: { h24: 1 }, volume: { h24: 5 }, marketCap: 10, liquidity: { usd: 10 } },
        { baseToken: { address: A }, priceChange: { h24: 12.4 }, volume: { h24: 900 }, fdv: 777, liquidity: { usd: 500 } },
      ])) as typeof fetch);
    expect(tokens[0].coin).toBe(A);
    expect(market.get(A)).toEqual({ change24h: 12.4, volume24h: 900, mcap: 777 });
  });

  it("(b) sortRows by each key, nulls last, ties by symbol", () => {
    const r = (symbol: string, volume24h: number | null, mcap: number | null, shipping: number | null) =>
      ({ symbol, volume24h, mcap, shipping }) as Row;
    const rows = [r("B", 1, null, 2), r("A", 1, 5, null), r("C", null, 9, 2), r("D", 7, 1, 9)];
    expect(sortRows(rows, "volume").map((x) => x.symbol)).toEqual(["D", "A", "B", "C"]);
    expect(sortRows(rows, "mcap").map((x) => x.symbol)).toEqual(["C", "A", "D", "B"]);
    expect(sortRows(rows, "shipping").map((x) => x.symbol)).toEqual(["D", "B", "C", "A"]);
  });

  it("(c) EarnKit 503 or network error gives [] and a log, never a throw", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchBuilderTokens((() => json({}, 503)) as typeof fetch)).toEqual([]);
    expect(await fetchBuilderTokens((() => Promise.reject(new Error("net"))) as typeof fetch)).toEqual([]);
    expect(await fetchMarket([A], (() => json({}, 500)) as typeof fetch)).toEqual(new Map());
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("(d) no DexScreener pair means no entry (nulls at merge)", async () => {
    const m = await fetchMarket([A, B], (() =>
      json([{ baseToken: { address: B }, volume: { h24: 1 }, liquidity: { usd: 1 } }])) as typeof fetch);
    expect(m.has(A)).toBe(false);
    expect(m.get(B)).toEqual({ change24h: null, volume24h: 1, mcap: null });
  });

  it("(e) sanitizes photo, page and address", async () => {
    const rows = await fetchBuilderTokens((() =>
      json([
        tok({ photo: "http://x.io/a.png" }),
        tok({ coin: B, page: "https://evil.com/b" }),
        tok({ coin: "0xnothex", page: "https://earnkit.com/c" }),
        tok({ coin: "0x" + "C".repeat(40) }),
      ])) as typeof fetch);
    expect(rows.map((r) => r.coin)).toEqual([A, "0x" + "c".repeat(40)]);
    expect(rows[0].photo).toBeNull();
    expect(rows[0].tradeUrl).toBe(`https://app.uniswap.org/swap?chain=base&outputCurrency=${A}`);
  });

  it("hung fetches resolve to the fallback within the timeout", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const hang = ((_u: unknown, init?: RequestInit) =>
      new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))))) as typeof fetch;
    const t0 = Date.now();
    expect(await fetchBuilderTokens(hang, 50)).toEqual([]);
    expect(await fetchMarket([A], hang, 50)).toEqual(new Map());
    expect(Date.now() - t0).toBeLessThan(1500);
    err.mockRestore();
  });

  it("a later DexScreener batch failing keeps earlier batches", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const addrs = Array.from({ length: 31 }, (_, i) => "0x" + i.toString(16).padStart(40, "0"));
    let n = 0;
    const m = await fetchMarket(addrs, (() =>
      ++n === 1
        ? json([{ baseToken: { address: addrs[0] }, volume: { h24: 4 }, liquidity: { usd: 1 } }])
        : json({}, 500)) as typeof fetch);
    expect(m.get(addrs[0])?.volume24h).toBe(4);
    expect(m.has(addrs[30])).toBe(false);
    err.mockRestore();
  });

  it("page origin is parsed, not prefix-matched", async () => {
    const rows = await fetchBuilderTokens((() =>
      json([tok({ page: "https://earnkit.com.evil.io/a" }), tok({ coin: B, page: "https://earnkit.com@evil.io/a" })])) as typeof fetch);
    expect(rows).toEqual([]);
  });
});

describe("leaderboard() keeps the last good data", () => {
  it("success then failure returns the previous rows and market data", async () => {
    vi.resetModules();
    vi.doMock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const mod = await import("../leaderboard");
    vi.stubGlobal("fetch", (url: string) =>
      String(url).includes("dexscreener")
        ? json([{ baseToken: { address: A }, volume: { h24: 9 }, liquidity: { usd: 1 } }])
        : json([tok()]));
    const first = await mod.leaderboard();
    expect(first[0].volume24h).toBe(9);
    vi.stubGlobal("fetch", () => json({}, 503));
    expect(await mod.leaderboard()).toEqual(first);
    vi.unstubAllGlobals();
    vi.doUnmock("next/cache");
    err.mockRestore();
  });
});
