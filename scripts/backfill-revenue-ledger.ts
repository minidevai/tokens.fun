/**
 * Seed token_revenue_ledger from current deployed_tokens. One-off; the revenue
 * cron maintains it afterward. Safe to re-run (idempotent upsert; never resets
 * the `excluded` flag). npx tsx scripts/backfill-revenue-ledger.ts
 */
import * as dotenv from "dotenv";
dotenv.config({ path: ".env" });
import { neon } from "@neondatabase/serverless";

const MINI = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

async function main() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`
    CREATE TABLE IF NOT EXISTS token_revenue_ledger (
      token_address text PRIMARY KEY,
      name text,
      doppler_revenue_usd numeric NOT NULL DEFAULT 0,
      excluded boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  const res = await sql`
    INSERT INTO token_revenue_ledger (token_address, name, doppler_revenue_usd, updated_at)
    SELECT lower(token_address), name,
           CAST(NULLIF(doppler_collected_revenue_usd, '') AS numeric), now()
    FROM deployed_tokens
    WHERE lower(token_address) <> ${MINI}
      AND CAST(NULLIF(doppler_collected_revenue_usd, '') AS numeric) > 0
    ON CONFLICT (token_address) DO UPDATE SET
      doppler_revenue_usd = EXCLUDED.doppler_revenue_usd,
      name = EXCLUDED.name,
      updated_at = now()
    RETURNING token_address`;
  console.log(`Seeded ${res.length} tokens into the ledger.`);
  const tot = await sql`SELECT COALESCE(SUM(doppler_revenue_usd),0) AS t, COUNT(*) AS n FROM token_revenue_ledger WHERE NOT excluded`;
  console.log(`Ledger total: $${Number(tot[0].t).toFixed(2)} across ${tot[0].n} rows`);
}

main().catch((e) => { console.error(e); process.exit(1); });
