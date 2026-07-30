/**
 * One-off: fix a token's stored image_url in our DB (deployed_tokens + token_apps).
 * DATABASE_URL is loaded from .env.local into process.env — never printed/logged.
 *
 *   node scripts/updateTokenImageDb.mjs
 *
 * Overrides: TOKEN=0x...  IMAGE_URL=https://...
 */
import "dotenv/config";
import { config } from "dotenv";
config({ path: ".env.local" }); // .env.local wins if present

import { neon } from "@neondatabase/serverless";

const TOKEN = (process.env.TOKEN || "0xb1eb360e83e46f2768c58a508d972ed55d7132be").trim().toLowerCase();
const IMAGE_URL = (
  process.env.IMAGE_URL ||
  "https://res.cloudinary.com/dzr8cn56i/image/upload/v1785418280/launchpad-tokens/token-1785418279864.png"
).trim();

if (!process.env.DATABASE_URL) {
  console.error("❌ DATABASE_URL not set (checked .env.local / .env).");
  process.exit(1);
}
if (!/^https:\/\//.test(IMAGE_URL)) {
  console.error(`❌ IMAGE_URL must be https://: ${IMAGE_URL}`);
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

async function main() {
  console.log("Token:    ", TOKEN);
  console.log("New image:", IMAGE_URL);
  console.log("──────────────────────────────────────────────");

  // BEFORE
  const dtBefore = await sql`
    select token_address, name, symbol, image_url
    from deployed_tokens where lower(token_address) = ${TOKEN}`;
  const taBefore = await sql`
    select token_address, image_url
    from token_apps where lower(token_address) = ${TOKEN}`;

  if (dtBefore.length === 0) {
    console.error("❌ No deployed_tokens row for that address. Nothing updated.");
    process.exit(1);
  }
  console.log("deployed_tokens (before):", dtBefore[0].name, `(${dtBefore[0].symbol})`, "\n  image_url =", dtBefore[0].image_url);
  console.log("token_apps rows:", taBefore.length, taBefore[0] ? `\n  image_url = ${taBefore[0].image_url}` : "");
  console.log("──────────────────────────────────────────────");

  // UPDATE
  const dtAfter = await sql`
    update deployed_tokens set image_url = ${IMAGE_URL}
    where lower(token_address) = ${TOKEN}
    returning token_address, image_url`;
  const taAfter = await sql`
    update token_apps set image_url = ${IMAGE_URL}
    where lower(token_address) = ${TOKEN}
    returning token_address, image_url`;

  console.log(`✅ deployed_tokens updated: ${dtAfter.length} row(s)`);
  console.log(`✅ token_apps updated:      ${taAfter.length} row(s)`);
  console.log("New image_url now:", dtAfter[0]?.image_url);
}

main().catch((e) => {
  // Print only the message, never the connection string.
  console.error("❌", e?.message || String(e));
  process.exit(1);
});
