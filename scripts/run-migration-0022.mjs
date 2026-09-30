import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

config({ path: ".env.local" });
config({ path: ".env" });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const sqlPath = join(__dirname, "..", "db", "migrations", "0022_fee_events.sql");
const sql = readFileSync(sqlPath, "utf8");

const client = neon(url);
const statements = sql
  .split(/;\s*\n/)
  .map((s) => s.replace(/--.*$/gm, "").trim())
  .filter((s) => s.length > 0);

console.log(`Running ${statements.length} statement(s) from 0022_fee_events.sql`);
for (const stmt of statements) {
  console.log(">", stmt.slice(0, 120).replace(/\s+/g, " "));
  await client.query(stmt);
}

const verify = await client.query(
  `SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('fee_events','fee_locker_flows','fee_recipient_updates','fee_index_cursor',
                         'fee_token_prices','fee_token_meta','fee_reconciliation_runs',
                         'v_platform_revenue_daily','v_mini_fees_daily','v_gross_fees_daily',
                         'v_creator_earnings_daily','v_referrer_earnings_by_token','v_fee_totals_by_token')
    ORDER BY table_name`,
);
console.log(`Verified ${verify.length}/13 relations:`, verify.map((r) => r.table_name));
if (verify.length !== 13) process.exit(1);
