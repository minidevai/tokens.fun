/**
 * Delete EVERY deployed_tokens row except the official MINI token, clearing the
 * leaderboard and everything derived from it. Child rows in token_apps, agents,
 * agent_apps and token_announcements are removed automatically via
 * ON DELETE CASCADE.
 *
 * SAFE BY DEFAULT: with no flag this only LISTS what would be deleted (dry run).
 * Pass --execute to actually delete.
 *
 * Usage:
 *   npx tsx scripts/keep-only-mini.ts             # dry run (list only)
 *   npx tsx scripts/keep-only-mini.ts --execute   # actually delete
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";
import { DOPPLER_CONTRACTS } from "../lib/contracts/dopplerContracts";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

// The platform's own token — the only one we keep.
const MINI_ADDRESS = DOPPLER_CONTRACTS.MINI.toLowerCase();

async function main() {
  const execute = process.argv.slice(2).includes("--execute");

  const rows = (await sql`
    SELECT token_address, name, symbol,
           creator_twitter_handle, creator_farcaster_username, created_at
    FROM deployed_tokens
    WHERE LOWER(token_address) <> ${MINI_ADDRESS}
    ORDER BY created_at DESC
  `) as any[];

  console.log(`\nKeeping only MINI: ${MINI_ADDRESS}`);
  console.log(`Matched ${rows.length} token(s) to delete:\n`);
  console.table(
    rows.map((r) => ({
      token_address: r.token_address,
      name: r.name,
      symbol: r.symbol,
      twitter: r.creator_twitter_handle ?? "",
      farcaster: r.creator_farcaster_username ?? "",
      created_at: r.created_at,
    }))
  );

  if (!execute) {
    console.log(
      "\nDRY RUN — nothing deleted. Re-run with --execute to delete these rows.\n"
    );
    return;
  }

  if (rows.length === 0) {
    console.log("\nNothing to delete.\n");
    return;
  }

  const result = (await sql`
    DELETE FROM deployed_tokens
    WHERE LOWER(token_address) <> ${MINI_ADDRESS}
    RETURNING token_address
  `) as any[];

  console.log(
    `\nDeleted ${result.length} token(s) (child app/agent/announcement rows cascaded). MINI kept.\n`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
