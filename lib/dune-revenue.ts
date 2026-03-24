const DUNE_API_KEY = process.env.DUNE_API_KEY;
const DUNE_MASTER_QUERY_ID = process.env.DUNE_MASTER_QUERY_ID || "6834571";

// In-memory cache for Dune master query results
let cachedRows: any[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function fetchDuneResults(): Promise<any[]> {
  const now = Date.now();
  if (cachedRows && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedRows;
  }

  if (!DUNE_API_KEY) {
    throw new Error("DUNE_API_KEY not configured");
  }

  const res = await fetch(
    `https://api.dune.com/api/v1/query/${DUNE_MASTER_QUERY_ID}/results`,
    { headers: { "X-Dune-API-Key": DUNE_API_KEY } }
  );

  if (!res.ok) {
    throw new Error(`Dune API error: ${res.status}`);
  }

  const data = await res.json();
  const rows = data?.result?.rows || [];

  cachedRows = rows;
  cacheTimestamp = now;

  return rows;
}

/**
 * Returns total platform revenue from Dune query 6817924 (revenue_usd column).
 * This query already aggregates to a total — used for the MINI token homepage display.
 */
export async function getTotalPlatformRevenue(): Promise<number> {
  if (!DUNE_API_KEY) return 0;
  try {
    const res = await fetch(
      "https://api.dune.com/api/v1/query/6817924/results",
      { headers: { "X-Dune-API-Key": DUNE_API_KEY } }
    );
    if (!res.ok) return 0;
    const data = await res.json();
    const row = data?.result?.rows?.[0];
    return Number(row?.revenue_usd) || 0;
  } catch {
    return 0;
  }
}

/**
 * Returns a map of lowercased wallet address -> total revenue USD.
 * Fetches from Dune API with 30-min in-memory cache.
 */
export async function getRevenueByWallet(): Promise<Map<string, number>> {
  const rows = await fetchDuneResults();
  const map = new Map<string, number>();

  for (const row of rows) {
    if (!row.token_owner_wallet) continue;
    const wallet = row.token_owner_wallet.toLowerCase();
    map.set(wallet, (map.get(wallet) || 0) + (Number(row.total_revenue_usd) || 0));
  }

  return map;
}
