import { unstable_cache } from "next/cache";

export type Row = {
  address: string;
  symbol: string;
  name: string;
  handle: string;
  photo: string | null;
  page: string;
  shipping: number | null;
  change24h: number | null;
  volume24h: number | null;
  mcap: number | null;
  tradeUrl: string;
};

export type BuilderTokenRow = {
  coin: string;
  symbol: string;
  handle: string;
  name: string;
  photo: string | null;
  shipping: number | null;
  streak: number | null;
  page: string;
  tradeUrl: string;
};

export type Market = { change24h: number | null; volume24h: number | null; mcap: number | null };

const ADDR = /^0x[0-9a-f]{40}$/;
const DEX = "https://api.dexscreener.com/tokens/v1/base/";

const earnkitBase = () => (process.env.EARNKIT_URL || "https://earnkit.com").replace(/\/+$/, "");
const earnkitOrigin = () => {
  try {
    return new URL(earnkitBase()).origin;
  } catch {
    return "https://earnkit.com";
  }
};
const pageOnEarnkit = (page: string): boolean => {
  try {
    const u = new URL(page);
    return u.protocol === "https:" && (u.origin === "https://earnkit.com" || u.origin === earnkitOrigin());
  } catch {
    return false;
  }
};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

const TIMEOUT_MS = 4000;

// Throws on any failure so the cache layer never stores an outage.
async function loadBuilderTokens(fetchFn: typeof fetch, timeoutMs: number): Promise<BuilderTokenRow[]> {
  {
    const res = await fetchFn(`${earnkitBase()}/api/builder-tokens`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`EarnKit builder-tokens ${res.status}`);
    const data: unknown = await res.json();
    if (!Array.isArray(data)) throw new Error("EarnKit builder-tokens: not an array");
    const out: BuilderTokenRow[] = [];
    for (const t of data as Record<string, unknown>[]) {
      const coin = str(t?.coin).toLowerCase();
      const page = str(t?.page);
      if (!ADDR.test(coin)) continue;
      if (!pageOnEarnkit(page)) continue;
      const photo = str(t.photo);
      out.push({
        coin,
        symbol: str(t.symbol),
        handle: str(t.handle),
        name: str(t.name),
        photo: photo.startsWith("https://") ? photo : null,
        shipping: num(t.shipping),
        streak: num(t.streak),
        page,
        tradeUrl: `https://app.uniswap.org/swap?chain=base&outputCurrency=${coin}`,
      });
    }
    return out;
  }
}

export async function fetchBuilderTokens(fetchFn: typeof fetch = fetch, timeoutMs = TIMEOUT_MS): Promise<BuilderTokenRow[]> {
  try {
    return await loadBuilderTokens(fetchFn, timeoutMs);
  } catch (e) {
    console.error("[leaderboard] EarnKit fetch failed:", e instanceof Error ? e.message : e);
    return [];
  }
}

async function loadMarket(addresses: string[], fetchFn: typeof fetch, timeoutMs: number) {
  const result = new Map<string, Market>();
  const addrs = [...new Set(addresses.map((a) => a.toLowerCase()).filter((a) => ADDR.test(a)))];
  let batches = 0;
  let okBatches = 0;
  for (let i = 0; i < addrs.length; i += 30) {
    const batch = addrs.slice(i, i + 30);
    batches++;
    try {
      const res = await fetchFn(`${DEX}${batch.join(",")}`, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`DexScreener ${res.status}`);
      const pairs: unknown = await res.json();
      if (!Array.isArray(pairs)) throw new Error("DexScreener: not an array");
      const bestLiq = new Map<string, number>();
      for (const p of pairs as Record<string, any>[]) {
        const a = str(p?.baseToken?.address).toLowerCase();
        if (!batch.includes(a)) continue;
        const liq = num(p?.liquidity?.usd) ?? 0;
        if (bestLiq.has(a) && (bestLiq.get(a) as number) >= liq) continue;
        bestLiq.set(a, liq);
        result.set(a, {
          change24h: num(p?.priceChange?.h24),
          volume24h: num(p?.volume?.h24),
          mcap: num(p?.marketCap) ?? num(p?.fdv),
        });
      }
      okBatches++;
    } catch (e) {
      // A failed batch only leaves its own addresses without data.
      console.error("[leaderboard] DexScreener fetch failed:", e instanceof Error ? e.message : e);
    }
  }
  return { result, batches, okBatches };
}

export async function fetchMarket(
  addresses: string[],
  fetchFn: typeof fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): Promise<Map<string, Market>> {
  return (await loadMarket(addresses, fetchFn, timeoutMs)).result;
}

export function sortRows(rows: Row[], by: "volume" | "mcap" | "shipping"): Row[] {
  const key = by === "volume" ? "volume24h" : by === "mcap" ? "mcap" : "shipping";
  return [...rows].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    if (x !== null && y !== null && x !== y) return y - x;
    return a.symbol.localeCompare(b.symbol);
  });
}

// The cached loaders throw on failure: unstable_cache does not store a throw.
const cachedTokens = unstable_cache(
  async () => {
    try {
      return await loadBuilderTokens(fetch, TIMEOUT_MS);
    } catch (e) {
      console.error("[leaderboard] EarnKit fetch failed:", e instanceof Error ? e.message : e);
      throw e;
    }
  },
  ["home-builder-tokens"],
  { revalidate: 60 },
);
const cachedMarket = unstable_cache(
  async (addrs: string[]) => {
    const { result, batches, okBatches } = await loadMarket(addrs, fetch, TIMEOUT_MS);
    if (batches > 0 && okBatches === 0) throw new Error("DexScreener unavailable");
    return [...result.entries()];
  },
  ["home-market"],
  { revalidate: 900 },
);

let lastGoodTokens: BuilderTokenRow[] = [];
let lastGoodMarket = new Map<string, Market>();

export async function leaderboard(): Promise<Row[]> {
  let tokens = lastGoodTokens;
  try {
    tokens = await cachedTokens();
    lastGoodTokens = tokens;
  } catch {
    // keep the last good list (empty only if there was never a success)
  }
  if (tokens.length === 0) return [];
  let market = lastGoodMarket;
  try {
    market = new Map(await cachedMarket(tokens.map((t) => t.coin).sort()));
    lastGoodMarket = market;
  } catch {
    // keep the last good market data
  }
  return tokens.map((t) => {
    const m = market.get(t.coin);
    return {
      address: t.coin,
      symbol: t.symbol,
      name: t.name,
      handle: t.handle,
      photo: t.photo,
      page: t.page,
      shipping: t.shipping,
      change24h: m?.change24h ?? null,
      volume24h: m?.volume24h ?? null,
      mcap: m?.mcap ?? null,
      tradeUrl: t.tradeUrl,
    };
  });
}
