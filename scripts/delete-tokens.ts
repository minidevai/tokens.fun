/**
 * Delete specific deployed_tokens rows by address (the test tokens).
 *
 * Child rows in token_apps / token_announcements are removed automatically via
 * ON DELETE CASCADE (same as scripts/delete-tokens-by-social.ts).
 *
 * SAFE BY DEFAULT: with no flag this only LISTS the matching tokens (dry run).
 * Pass --execute to actually delete.
 *
 * Usage (run from a checkout whose .env has DATABASE_URL):
 *   npx tsx scripts/delete-tokens.ts            # dry run — lists what would be deleted
 *   npx tsx scripts/delete-tokens.ts --execute  # actually delete
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

// The exact test tokens to remove — TEST/TST across both accounts. Nothing else
// is touched. Lower-cased; matched case-insensitively below.
const ADDRESSES = [
  "0xb7813801a37ab098f040c8d26ba3fb10ac91951d", // TEST / Test
  "0x7d875f0c162f8d5541513ee163521ccf0dddfcd5", // TEST / Test
  "0x1cf3d25d6e98fa54c76375df581fbb025dc495d5", // TEST / TEST
  "0x1a32dce240af6ed10b7e6f8e379336f99703f29a", // TEST / test
  "0x1c53c1471f0fe81f6b23d1f429e1017658a8f2ed", // TST  / TST
  "0x11adf8490b06b5fad72fda651227a7cbeb3d1e25", // TEST / test
].map((a) => a.toLowerCase());

async function main() {
  const execute = process.argv.slice(2).includes("--execute");

  const rows = (await sql`
    SELECT token_address, name, symbol, created_at
    FROM deployed_tokens
    WHERE LOWER(token_address) = ANY(${ADDRESSES})
    ORDER BY created_at DESC
  `) as Array<{
    token_address: string;
    name: string;
    symbol: string;
    created_at: string;
  }>;

  console.log(`\nMatched ${rows.length} of ${ADDRESSES.length} target token(s):\n`);
  console.table(
    rows.map((r) => ({
      token_address: r.token_address,
      name: r.name,
      symbol: r.symbol,
      created_at: r.created_at,
    })),
  );

  const missing = ADDRESSES.filter(
    (a) => !rows.some((r) => r.token_address.toLowerCase() === a),
  );
  if (missing.length) {
    console.log(`\nNot found (already gone?):\n  ${missing.join("\n  ")}`);
  }

  if (!execute) {
    console.log(`\nDry run — nothing deleted. Re-run with --execute to delete.\n`);
    return;
  }

  const result = await sql`
    DELETE FROM deployed_tokens
    WHERE LOWER(token_address) = ANY(${ADDRESSES})
  `;
  // neon returns an array for SELECT; DELETE returns [] but affects rows.
  console.log(`\nDeleted ${rows.length} token(s). Done.\n`);
  void result;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
