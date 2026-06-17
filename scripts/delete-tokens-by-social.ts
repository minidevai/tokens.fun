/**
 * Delete deployed_tokens rows created by specific socials (Twitter handle or
 * Farcaster username). Child rows in token_apps and token_announcements are
 * removed automatically via ON DELETE CASCADE.
 *
 * SAFE BY DEFAULT: with no flag this only LISTS the matching tokens (dry run).
 * Pass --execute to actually delete.
 *
 * Usage:
 *   npx tsx scripts/delete-tokens-by-social.ts                 # dry run (list only)
 *   npx tsx scripts/delete-tokens-by-social.ts --execute       # actually delete
 *   npx tsx scripts/delete-tokens-by-social.ts foo bar         # custom handles, dry run
 *   npx tsx scripts/delete-tokens-by-social.ts foo --execute   # custom handle, delete
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

// Default socials to target (matched case-insensitively, with/without a leading @).
const DEFAULT_HANDLES = ["AyushKatare17", "sudoNSlookup"];

function parseArgs() {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute");
  const handles = args.filter((a) => !a.startsWith("--"));
  return {
    execute,
    handles: (handles.length ? handles : DEFAULT_HANDLES).map((h) =>
      h.toLowerCase().replace(/^@/, "")
    ),
  };
}

async function main() {
  const { execute, handles } = parseArgs();

  const rows = (await sql`
    SELECT token_address, name, symbol,
           creator_twitter_handle, creator_farcaster_username, created_at
    FROM deployed_tokens
    WHERE LOWER(REPLACE(creator_twitter_handle, '@', '')) = ANY(${handles})
       OR LOWER(REPLACE(creator_farcaster_username, '@', '')) = ANY(${handles})
    ORDER BY created_at DESC
  `) as any[];

  console.log(`\nTargeting socials: ${handles.join(", ")}`);
  console.log(`Matched ${rows.length} token(s):\n`);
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

  const addresses = rows.map((r) => r.token_address);
  const result = (await sql`
    DELETE FROM deployed_tokens
    WHERE token_address = ANY(${addresses})
    RETURNING token_address
  `) as any[];

  console.log(`\nDeleted ${result.length} token(s) (child app/announcement rows cascaded).\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
