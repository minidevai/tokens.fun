import { formatUnits } from "viem";

export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function dayNoonUnix(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d, 12) / 1000;
}

/** DefiLlama historical price for `token` on `day` (UTC). null = no price; throws on HTTP failure. */
export async function fetchDailyPrice(fetchFn: FetchLike, chainKey: string, token: string, day: string): Promise<number | null> {
  const key = `${chainKey}:${token.toLowerCase()}`;
  const res = await fetchFn(`https://coins.llama.fi/prices/historical/${dayNoonUnix(day)}/${key}?searchWidth=12h`);
  if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status} for ${key} ${day}`);
  const body = (await res.json()) as { coins?: Record<string, { price?: number }> };
  const coin = Object.entries(body.coins ?? {}).find(([k]) => k.toLowerCase() === key)?.[1];
  const price = coin?.price;
  return typeof price === "number" && price > 0 ? price : null;
}

export function usdAtEarn(amountRaw: bigint, decimals: number, priceUsd: number): number {
  return Number(formatUnits(amountRaw, decimals)) * priceUsd;
}
