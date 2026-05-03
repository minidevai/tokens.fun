/**
 * Idempotent bootstrap so the dev Crystals env can drive the build
 * experience UI end-to-end against the test wallet's existing minidev
 * projects.
 *
 * The dev Crystals DB doesn't have deployed_tokens or token_apps rows for
 * test wallets that only ever used prod tokens.fun, so the build URL
 * (/app/[appId]/build) 404s without seeding. This script:
 *   1. Ensures a `users` row exists for the wallet
 *   2. Inserts a synthetic `deployed_tokens` row pointing at the
 *      minidev project's address space (tokenAddress ≠ on-chain reality
 *      in dev — that's fine, dev doesn't trade)
 *   3. Inserts a `token_apps` row keyed to the existing minidev project
 *      with build_experience_enabled=true and source='minidev'
 *
 * Output: APP_ID for the user to plug into `/app/<id>/build`.
 *
 * Usage:
 *   npx tsx scripts/_bootstrap-build-experience-test.ts \
 *     <walletAddress> <minidevProjectId> <tokenAddress> <tokenName> <tokenSymbol>
 *
 * Cleanup (single-row, by APP_ID printed below):
 *   DELETE FROM token_apps WHERE id = '<APP_ID>';
 *   -- only delete the synthetic deployed_tokens row if you also created it:
 *   DELETE FROM deployed_tokens WHERE token_address = '<TOKEN_ADDRESS>';
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";
import { randomUUID } from "crypto";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  const [walletRaw, projectId, tokenAddressRaw, tokenName, tokenSymbol] =
    process.argv.slice(2);

  if (!walletRaw || !projectId || !tokenAddressRaw || !tokenName || !tokenSymbol) {
    console.error(
      "usage: npx tsx scripts/_bootstrap-build-experience-test.ts <wallet> <minidevProjectId> <tokenAddress> <tokenName> <tokenSymbol>",
    );
    process.exit(2);
  }

  const wallet = walletRaw.toLowerCase();
  const tokenAddress = tokenAddressRaw.toLowerCase();

  console.log("step 1: ensure users row");
  const existingUsers = await sql`
    SELECT id, wallet_address FROM users WHERE LOWER(wallet_address) = ${wallet} LIMIT 1
  `;
  let userId: string;
  if (existingUsers.length > 0) {
    userId = existingUsers[0].id;
    console.log("  found user:", userId);
  } else {
    userId = `wallet_${wallet}`;
    await sql`
      INSERT INTO users (id, wallet_address, display_name)
      VALUES (${userId}, ${wallet}, ${wallet.slice(0, 6) + "…" + wallet.slice(-4)})
      ON CONFLICT (id) DO NOTHING
    `;
    console.log("  created user:", userId);
  }

  console.log("step 2: ensure deployed_tokens row");
  const existingTokens = await sql`
    SELECT token_address FROM deployed_tokens WHERE LOWER(token_address) = ${tokenAddress} LIMIT 1
  `;
  if (existingTokens.length > 0) {
    console.log("  found token:", tokenAddress);
  } else {
    await sql`
      INSERT INTO deployed_tokens (
        id, token_address, name, symbol, deployer_address, original_admin, token_admin,
        user_id, total_supply, deployed_at, tx_hash
      ) VALUES (
        ${randomUUID()}, ${tokenAddress}, ${tokenName}, ${tokenSymbol},
        ${wallet}, ${wallet}, ${wallet},
        ${userId}, '100000000000000000000000000000', NOW(),
        ${"0x" + "0".repeat(64)}
      )
      ON CONFLICT (token_address) DO NOTHING
    `;
    console.log("  inserted synthetic deployed_tokens row for:", tokenAddress);
  }

  console.log("step 3: ensure token_apps row");
  const existingApps = await sql`
    SELECT id, build_experience_enabled FROM token_apps
    WHERE minidev_project_id = ${projectId} LIMIT 1
  `;
  let appId: string;
  if (existingApps.length > 0) {
    appId = existingApps[0].id;
    if (!existingApps[0].build_experience_enabled) {
      await sql`UPDATE token_apps SET build_experience_enabled = true WHERE id = ${appId}`;
      console.log("  flipped build_experience_enabled=true on:", appId);
    } else {
      console.log("  found app:", appId);
    }
  } else {
    appId = randomUUID();
    await sql`
      INSERT INTO token_apps (
        id, token_address, added_by_user_id, source, name, description,
        url, minidev_project_id, minidev_build_status,
        is_live, is_primary, sort_order, build_experience_enabled
      ) VALUES (
        ${appId}, ${tokenAddress}, ${userId}, 'minidev',
        ${tokenName}, 'Bootstrapped for build experience testing',
        ${"https://tokens.fun/app/" + appId},
        ${projectId}, 'completed',
        false, false, 999, true
      )
    `;
    console.log("  inserted token_apps row:", appId);
  }

  console.log("");
  console.log("=== Ready to test ===");
  console.log(`  Open http://localhost:3003/app/${appId}`);
  console.log(`  Then click Continue Building → http://localhost:3003/app/${appId}/build`);
  console.log("");
  console.log("Cleanup when done:");
  console.log(`  DELETE FROM token_apps WHERE id = '${appId}';`);
  console.log(`  DELETE FROM deployed_tokens WHERE token_address = '${tokenAddress}';`);
  console.log(`  -- (skip if the deployed_tokens row was real, not synthetic)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
