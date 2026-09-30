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
const sqlPath = join(__dirname, "..", "db", "migrations", "0023_mini_protocol.sql");
const sql = readFileSync(sqlPath, "utf8");

const client = neon(url);
const statements = sql
  .split(/;\s*\n/)
  .map((s) => s.replace(/--.*$/gm, "").trim())
  .filter((s) => s.length > 0);

console.log(`Running ${statements.length} statement(s) from 0023_mini_protocol.sql`);
for (const stmt of statements) {
  console.log(">", stmt.slice(0, 120).replace(/\s+/g, " "));
  await client.query(stmt);
}

const verify = await client.query(
  `SELECT protocol FROM deployed_tokens WHERE lower(token_address) = '0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07'`,
);
console.log("MINI protocol:", verify.map((r) => r.protocol));
if (verify.length !== 1 || verify[0].protocol !== "clanker") process.exit(1);
