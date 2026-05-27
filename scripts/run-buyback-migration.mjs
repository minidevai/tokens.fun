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
const sqlPath = join(
  __dirname,
  "..",
  "db",
  "migrations",
  "0016_add_per_token_buyback.sql",
);
const sql = readFileSync(sqlPath, "utf8");

const client = neon(url);
const statements = sql
  .split(/;\s*\n/)
  .map((s) => s.replace(/--.*$/gm, "").trim())
  .filter((s) => s.length > 0);

console.log(`Running ${statements.length} statement(s) from 0016_add_per_token_buyback.sql`);
for (const stmt of statements) {
  console.log(">", stmt.slice(0, 120).replace(/\s+/g, " "));
  await client.query(stmt);
}

const verify = await client.query(
  `SELECT column_name, data_type, column_default
     FROM information_schema.columns
    WHERE table_name = 'deployed_tokens'
      AND column_name IN ('buyback_wallet_address', 'buyback_config_id', 'buyback_percent')
    ORDER BY column_name`,
);
console.log("Verified columns:", verify);
