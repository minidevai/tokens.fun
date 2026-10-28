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
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export async function fetchBuilderTokens(fetchFn: typeof fetch = fetch): Promise<BuilderTokenRow[]> {
  try {
    const res = await fetchFn(`${earnkitBase()}/api/builder-tokens`, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`EarnKit builder-tokens ${res.status}`);
    const data: unknown = await res.json();
    if (!Array.isArray(data)) throw new Error("EarnKit builder-tokens: not an array");
    const out: BuilderTokenRow[] = [];
    for (const t of data as Record<string, unknown>[]) {
      const coin = str(t?.coin).toLowerCase();
      const page = str(t?.page);
      if (!ADDR.test(coin)) continue;
      if (!page.startsWith("https://earnkit.com/") && !page.startsWith(`${earnkitOrigin()}/`)) continue;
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
  } catch (e) {
    console.error("[leaderboard] EarnKit fetch failed:", e instanceof Error ? e.message : e);
    return [];
  }
}

export async function fetchMarket(addresses: string[], fetchFn: typeof fetch = fetch): Promise<Map<string, Market>> {
  const result = new Map<string, Market>();
  const addrs = [...new Set(addresses.map((a) => a.toLowerCase()).filter((a) => ADDR.test(a)))];
  const bestLiq = new Map<string, number>();
  try {
    for (let i = 0; i < addrs.length; i += 30) {
      const res = await fetchFn(`${DEX}${addrs.slice(i, i + 30).join(",")}`);
      if (!res.ok) throw new Error(`DexScreener ${res.status}`);
      const pairs: unknown = await res.json();
      if (!Array.isArray(pairs)) throw new Error("DexScreener: not an array");
      for (const p of pairs as Record<string, any>[]) {
        const a = str(p?.baseToken?.address).toLowerCase();
        if (!addrs.includes(a)) continue;
        const liq = num(p?.liquidity?.usd) ?? 0;
        if (bestLiq.has(a) && (bestLiq.get(a) as number) >= liq) continue;
        bestLiq.set(a, liq);
        result.set(a, {
          change24h: num(p?.priceChange?.h24),
          volume24h: num(p?.volume?.h24),
          mcap: num(p?.marketCap) ?? num(p?.fdv),
        });
      }
    }
    return result;
  } catch (e) {
    console.error("[leaderboard] DexScreener fetch failed:", e instanceof Error ? e.message : e);
    return new Map();
  }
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

const cachedTokens = unstable_cache(() => fetchBuilderTokens(), ["home-builder-tokens"], { revalidate: 60 });
const cachedMarket = unstable_cache(
  async (addrs: string[]) => [...(await fetchMarket(addrs)).entries()],
  ["home-market"],
  { revalidate: 900 },
);

export async function leaderboard(): Promise<Row[]> {
  const tokens = await cachedTokens();
  if (tokens.length === 0) return [];
  const market = new Map(await cachedMarket(tokens.map((t) => t.coin).sort()));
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
