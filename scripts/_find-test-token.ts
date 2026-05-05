/**
 * One-off: list deployed_tokens rows for a wallet (cross-referenced with
 * minidevIdeaId so we know which ones came through the save-idea flow).
 *
 * Usage: npx tsx scripts/_find-test-token.ts 0xWallet
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  const wallet = (process.argv[2] || "").toLowerCase();
  if (!wallet) {
    console.error("usage: npx tsx scripts/_find-test-token.ts 0x...");
    process.exit(2);
  }

  const rows = await sql`
    SELECT
      token_address,
      name,
      symbol,
      minidev_idea_id,
      minidev_build_status,
      app_url,
      deployer_address,
      original_admin,
      token_admin
    FROM deployed_tokens
    WHERE LOWER(deployer_address) = ${wallet}
       OR LOWER(original_admin) = ${wallet}
       OR LOWER(token_admin) = ${wallet}
    ORDER BY created_at DESC
    LIMIT 8
  `;

  console.log(`\nFound ${rows.length} deployed_tokens for wallet ${wallet}\n`);
  for (const r of rows) {
    console.log(`Token: ${r.token_address}`);
    console.log(`  name:                 ${r.name} (${r.symbol})`);
    console.log(`  minidevIdeaId:        ${r.minidev_idea_id ?? "(null)"}`);
    console.log(`  minidevBuildStatus:   ${r.minidev_build_status ?? "(null)"}`);
    console.log(`  appUrl:               ${r.app_url ?? "(null)"}`);
    console.log();
  }

  // Pick best target: a token with a minidev_idea_id (so chat/build is meaningful)
  const eligible = rows.find((r: any) => r.minidev_idea_id);
  if (eligible) {
    console.log("--- best test target ---");
    console.log(`TOKEN_ADDRESS=${eligible.token_address}`);
    console.log(`MINIDEV_PROJECT_ID=${eligible.minidev_idea_id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
