import * as dotenv from "dotenv";
import { neon } from "@neondatabase/serverless";

dotenv.config({ path: ".env" });

const DATABASE_URL = process.env.DATABASE_URL!;
const DUNE_API_KEY = process.env.DUNE_API_KEY!;
const DUNE_MASTER_QUERY_ID = process.env.DUNE_MASTER_QUERY_ID || "6834571";

if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");
if (!DUNE_API_KEY) throw new Error("DUNE_API_KEY is not set");

const sql = neon(DATABASE_URL);

async function fetchDuneRows(queryId: string): Promise<Record<string, unknown>[]> {
  const res = await fetch(
    `https://api.dune.com/api/v1/query/${queryId}/results`,
    { headers: { "X-Dune-API-Key": DUNE_API_KEY } }
  );
  if (!res.ok) throw new Error(`Dune query ${queryId} failed: ${res.status}`);
  const data = await res.json();
  return data?.result?.rows ?? [];
}

async function refreshPerTokenQueries() {
  const tokens = await sql`
    SELECT id, token_address, dune_query_ids, dune_revenue_column
    FROM deployed_tokens
    WHERE dune_query_ids IS NOT NULL
      AND dune_revenue_column IS NOT NULL
      AND dune_revenue_column <> ''
  `;

  let updated = 0;
  let failed = 0;

  for (const token of tokens) {
    try {
      const queryIds = token.dune_query_ids as string[];
      const revenueColumn = token.dune_revenue_column as string;
      if (!queryIds?.length) continue;

      let totalRevenue = 0;
      for (const queryId of queryIds) {
        if (!/^\d+$/.test(queryId.trim())) continue;
        const rows = await fetchDuneRows(queryId.trim());
        for (const row of rows) {
          const val = Number(row[revenueColumn]);
          if (Number.isFinite(val) && val >= 0) totalRevenue += val;
        }
      }

      await sql`
        UPDATE deployed_tokens
        SET dune_revenue_cached = ${String(totalRevenue)},
            dune_last_fetched_at = NOW()
        WHERE id = ${token.id}
      `;
      updated++;
    } catch (err) {
      console.error(`[dune] per-token failed ${token.token_address}: ${(err as Error).message}`);
      failed++;
    }
  }

  return { updated, failed, total: tokens.length };
}

async function refreshMasterQuery() {
  const rows = await fetchDuneRows(DUNE_MASTER_QUERY_ID);

  const revenueByWallet = new Map<string, number>();
  for (const row of rows) {
    if (!row.token_owner_wallet) continue;
    const wallet = (row.token_owner_wallet as string).toLowerCase();
    revenueByWallet.set(wallet, (revenueByWallet.get(wallet) ?? 0) + (Number(row.total_revenue_usd) || 0));
  }

  const tokens = await sql`
    SELECT id, token_admin
    FROM deployed_tokens
    WHERE dune_query_ids IS NULL
      AND token_admin IS NOT NULL
  `;

  let updated = 0;
  for (const token of tokens) {
    const revenue = revenueByWallet.get((token.token_admin as string).toLowerCase());
    if (revenue && revenue > 0) {
      await sql`
        UPDATE deployed_tokens
        SET dune_revenue_cached = ${String(revenue)},
            dune_last_fetched_at = NOW()
        WHERE id = ${token.id}
      `;
      updated++;
    }
  }

  return { updated, total: tokens.length, wallets: revenueByWallet.size };
}

async function main() {
  const start = Date.now();

  const [perToken, master] = await Promise.allSettled([
    refreshPerTokenQueries(),
    refreshMasterQuery(),
  ]);

  const pt = perToken.status === "fulfilled" ? perToken.value : { error: (perToken.reason as Error).message };
  const m  = master.status  === "fulfilled" ? master.value  : { error: (master.reason  as Error).message };
  const ms = Date.now() - start;

  console.log(`[dune] refresh done in ${ms}ms | per-token: ${JSON.stringify(pt)} | master: ${JSON.stringify(m)}`);
}

main().catch((err) => {
  console.error(`[dune] fatal: ${(err as Error).message}`);
  process.exit(1);
});
