/**
 * One-off: insert a token_apps row pointing at an existing minidev-backend
 * project so we can drive the Phase 2 proxy smoke test against it. Idempotent:
 * if a row already exists for the (token, projectId) pair, prints its id
 * instead of duplicating.
 *
 * Usage:
 *   npx tsx scripts/_create-test-app-row.ts \
 *     <tokenAddress> <minidevProjectId> <walletAddress> [--primary]
 *
 * Defaults: source=minidev, isPrimary=false, buildExperienceEnabled=true.
 * Pass --primary to set isPrimary=true (will fail if another primary already
 * exists for the token — that's the unique index doing its job).
 *
 * SAFE TO REVERSE:
 *   DELETE FROM token_apps WHERE id = '<printed id>';
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";
import crypto from "crypto";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  const [tokenAddress, projectId, walletAddress, ...flags] = process.argv.slice(2);
  const isPrimary = flags.includes("--primary");

  if (!tokenAddress || !projectId || !walletAddress) {
    console.error(
      "usage: npx tsx scripts/_create-test-app-row.ts <tokenAddress> <minidevProjectId> <walletAddress> [--primary]",
    );
    process.exit(2);
  }

  // Resolve user_id from wallet (token_apps.added_by_user_id is FK to users.id)
  const userRows = await sql`
    SELECT id, wallet_address FROM users
    WHERE LOWER(wallet_address) = ${walletAddress.toLowerCase()}
    LIMIT 1
  `;
  if (userRows.length === 0) {
    console.error(`No users row for wallet ${walletAddress}. Has this wallet ever signed in to tokens.fun?`);
    process.exit(1);
  }
  const userId = userRows[0].id;
  console.log(`Resolved user: ${userId}`);

  // Pull token name + url for friendly defaults — read from deployed_tokens.
  const tokenRows = await sql`
    SELECT name, app_url, minidev_preview_url, minidev_build_status
    FROM deployed_tokens
    WHERE LOWER(token_address) = ${tokenAddress.toLowerCase()}
    LIMIT 1
  `;
  if (tokenRows.length === 0) {
    console.error(`No deployed_tokens row for ${tokenAddress}`);
    process.exit(1);
  }
  const t = tokenRows[0];

  // Idempotency: token_apps.minidev_project_id is UNIQUE.
  const existing = await sql`
    SELECT id, build_experience_enabled FROM token_apps
    WHERE minidev_project_id = ${projectId}
  `;
  if (existing.length > 0) {
    console.log(`Row already exists for projectId ${projectId}:`);
    console.log(`  APP_ID=${existing[0].id}`);
    console.log(`  buildExperienceEnabled=${existing[0].build_experience_enabled}`);
    if (!existing[0].build_experience_enabled) {
      console.log("Flipping build_experience_enabled=true for testing...");
      await sql`UPDATE token_apps SET build_experience_enabled = true WHERE id = ${existing[0].id}`;
      console.log("Done.");
    }
    process.exit(0);
  }

  const id = crypto.randomUUID();
  const url = t.app_url || t.minidev_preview_url || "https://placeholder.tokens.fun";

  await sql`
    INSERT INTO token_apps (
      id, token_address, added_by_user_id, source, name, description,
      url, minidev_project_id, minidev_preview_url, minidev_build_status,
      is_live, is_primary, sort_order, build_experience_enabled
    ) VALUES (
      ${id}, ${tokenAddress.toLowerCase()}, ${userId}, 'minidev',
      ${t.name || "Test app"}, 'Created by Phase 2 smoke test',
      ${url}, ${projectId}, ${t.minidev_preview_url}, ${t.minidev_build_status || "completed"},
      false, ${isPrimary}, 999, true
    )
  `;
  console.log(`Created token_apps row: ${id}`);
  console.log(`  APP_ID=${id}`);
  console.log("");
  console.log("To clean up after testing:");
  console.log(`  DELETE FROM token_apps WHERE id = '${id}';`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
