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
const sqlPath = join(__dirname, "..", "db", "migrations", "0023_gross_fees_include_builder_bonus.sql");
const sql = readFileSync(sqlPath, "utf8");

const client = neon(url);
const statements = sql
  .split(/;\s*\n/)
  .map((s) => s.replace(/--.*$/gm, "").trim())
  .filter((s) => s.length > 0);

console.log(`Running ${statements.length} statement(s) from 0023_gross_fees_include_builder_bonus.sql`);
for (const stmt of statements) {
  console.log(">", stmt.slice(0, 120).replace(/\s+/g, " "));
  await client.query(stmt);
}

const verify = await client.query(
  `SELECT view_definition FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'v_gross_fees_daily'`,
);
if (verify.length !== 1 || !verify[0].view_definition.includes("builder_bonus")) {
  console.error("v_gross_fees_daily does not include 'builder_bonus' after running the migration");
  process.exit(1);
}
console.log("Verified: v_gross_fees_daily now includes role = 'builder_bonus'.");
