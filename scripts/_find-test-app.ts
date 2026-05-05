/**
 * One-off: list token_apps rows for a wallet so we can find a real appId
 * to drive the Phase 2 proxy smoke test against. Outputs the first eligible
 * minidev app (with minidevProjectId set).
 *
 * Usage: npx tsx scripts/_find-test-app.ts 0xWallet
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
  console.error("usage: npx tsx scripts/_find-test-app.ts 0x...");
  process.exit(2);
}

const rows = await sql`
  SELECT
    a.id,
    a.token_address,
    a.source,
    a.name,
    a.minidev_project_id,
    a.minidev_build_status,
    a.build_experience_enabled,
    a.is_primary,
    u.wallet_address AS creator_wallet
  FROM token_apps a
  JOIN users u ON u.id = a.added_by_user_id
  WHERE LOWER(u.wallet_address) = ${wallet}
  ORDER BY a.created_at DESC
  LIMIT 10
`;

console.log(`\nFound ${rows.length} token_apps row(s) for wallet ${wallet}\n`);
for (const r of rows) {
  console.log(`App: ${r.id}`);
  console.log(`  name:                      ${r.name}`);
  console.log(`  source:                    ${r.source}`);
  console.log(`  tokenAddress:              ${r.token_address}`);
  console.log(`  minidevProjectId:          ${r.minidev_project_id ?? "(null)"}`);
  console.log(`  minidevBuildStatus:        ${r.minidev_build_status ?? "(null)"}`);
  console.log(`  buildExperienceEnabled:    ${r.build_experience_enabled}`);
  console.log(`  isPrimary:                 ${r.is_primary}`);
  console.log();
}

const eligible = rows.find(
  (r: any) =>
    r.source === "minidev" &&
    r.minidev_project_id &&
    r.build_experience_enabled === true,
);

if (eligible) {
  console.log("--- best test target (build-experience-enabled minidev app) ---");
  console.log(`APP_ID=${eligible.id}`);
} else {
  const minidevApp = rows.find((r: any) => r.source === "minidev" && r.minidev_project_id);
  if (minidevApp) {
    console.log("--- found minidev app, but build_experience_enabled=false ---");
    console.log(`Run this to flip it for testing:`);
    console.log(
      `  UPDATE token_apps SET build_experience_enabled = true WHERE id = '${minidevApp.id}';`,
    );
    console.log(`APP_ID=${minidevApp.id}  (will still 404 from proxies until flipped)`);
  } else {
    console.log("--- no minidev token_apps rows for this wallet ---");
    console.log("You'll need to create one before the proxy smoke test can hit the happy path.");
  }
}
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
