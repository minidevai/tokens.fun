/**
 * Backfill script: populate `token_apps` from legacy 1:1 fields on `deployed_tokens`.
 *
 * Run this ONCE per environment after migration 0012 has been applied. Idempotent:
 * re-running produces zero new inserts and zero updates.
 *
 * Usage:
 *   npx tsx scripts/backfill-token-apps.ts           (dry-run, prints plan)
 *   npx tsx scripts/backfill-token-apps.ts --apply   (executes the backfill)
 *
 * What it does:
 *   1. Pre-check: find any deployed_tokens rows whose userId does not resolve to
 *      a live users.id row. These would cause FK violations on insert (token_apps
 *      .addedByUserId is ON DELETE RESTRICT). Reports them and exits without
 *      writing if any exist — fix manually before re-running.
 *   2. Backfill NULL originalAdmin from tokenAdmin for every deployed_tokens row
 *      where originalAdmin IS NULL. This fixes legacy rows so the
 *      requireTokenCreator auth helper has a creator wallet to compare against.
 *   3. For every deployed_tokens row that has ANY legacy app field populated
 *      AND no token_apps row yet, insert one token_apps row marked as primary.
 *
 * Safety:
 *   - Dry-run by default — requires `--apply` to write.
 *   - Idempotent: the insert is guarded by a NOT EXISTS clause keyed by
 *     tokenAddress, and the partial unique index enforces it at the DB level.
 *   - NOTE: the neon http driver does not support multi-statement transactions.
 *     This script runs statements sequentially with an idempotent design so
 *     re-running after partial failure is safe — the pre-check + NOT EXISTS
 *     guard ensures no duplicate inserts. For true atomic apply, run against a
 *     direct-pg client; this is the shape to use if the script ever grows
 *     beyond a one-off.
 */

import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";
import { randomUUID } from "crypto";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local"), override: true });

const APPLY = process.argv.includes("--apply");
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL must be set");
  process.exit(1);
}

const sql = neon(DATABASE_URL);

async function main() {
  const mode = APPLY ? "APPLY" : "DRY-RUN";
  console.log(`[backfill-token-apps] Running in ${mode} mode`);

  // 1. Pre-check: orphan userIds, narrowed to rows that WOULD be inserted.
  //    Rows with no app fields populated don't trigger an insert, so an orphan
  //    user_id on those rows should not block the migration.
  const orphans = (await sql`
    SELECT dt.id, dt.token_address
    FROM deployed_tokens dt
    LEFT JOIN users u ON dt.user_id = u.id
    WHERE u.id IS NULL
      AND (
        dt.app_url IS NOT NULL
        OR dt.minidev_idea_id IS NOT NULL
        OR dt.minidev_preview_url IS NOT NULL
        OR dt.custom_slug IS NOT NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM token_apps ta WHERE ta.token_address = dt.token_address
      )
  `) as Array<{ id: string; token_address: string }>;

  if (orphans.length > 0) {
    console.error(
      `[backfill-token-apps] ABORT: found ${orphans.length} deployed_tokens rows with orphan user_id. ` +
        `These must be resolved (delete or reassign) before the backfill can run — token_apps.added_by_user_id is ON DELETE RESTRICT.`,
    );
    console.error("First 10 orphans:", orphans.slice(0, 10));
    process.exit(1);
  }
  console.log("[backfill-token-apps] Pre-check PASS: no orphan userIds");

  // 2. Count candidates so the dry-run output is useful.
  const [nullAdminCount] = (await sql`
    SELECT COUNT(*)::int AS n FROM deployed_tokens WHERE original_admin IS NULL
  `) as Array<{ n: number }>;
  console.log(
    `[backfill-token-apps] ${nullAdminCount.n} rows need original_admin backfill`,
  );

  const [insertCount] = (await sql`
    SELECT COUNT(*)::int AS n
    FROM deployed_tokens dt
    WHERE (
      dt.app_url IS NOT NULL
      OR dt.minidev_idea_id IS NOT NULL
      OR dt.minidev_preview_url IS NOT NULL
      OR dt.custom_slug IS NOT NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM token_apps ta WHERE ta.token_address = dt.token_address
    )
  `) as Array<{ n: number }>;
  console.log(
    `[backfill-token-apps] ${insertCount.n} token_apps rows to insert (idempotent: excludes tokens already backfilled)`,
  );

  if (!APPLY) {
    console.log("[backfill-token-apps] Dry-run complete. Re-run with --apply to execute.");
    return;
  }

  // 3. Apply. Neon's http driver does not support multi-statement transactions,
  //    but each statement is atomic on its own. For a single-writer one-off this
  //    is acceptable — the orphan pre-check + idempotent WHERE clause means
  //    partial failure is recoverable by re-running.
  console.log("[backfill-token-apps] Applying original_admin backfill...");
  const adminResult = await sql`
    UPDATE deployed_tokens
       SET original_admin = token_admin
     WHERE original_admin IS NULL
  ` as unknown as { rowCount?: number };
  console.log(
    `[backfill-token-apps] original_admin backfill done (${adminResult.rowCount ?? "?"} rows updated)`,
  );

  // 4. Insert token_apps rows. We generate ids client-side (uuid) so we can do a
  //    single INSERT ... SELECT without needing a uuid default on the column.
  const rowsToInsert = (await sql`
    SELECT
      dt.token_address,
      dt.user_id,
      CASE WHEN dt.minidev_idea_id IS NOT NULL THEN 'minidev' ELSE 'external' END AS source,
      dt.name,
      dt.description,
      dt.image_url,
      COALESCE(dt.app_url, dt.minidev_preview_url, '') AS url,
      dt.minidev_idea_id,
      dt.minidev_preview_url,
      dt.minidev_build_status,
      dt.minidev_setup_url,
      dt.custom_slug
    FROM deployed_tokens dt
    WHERE (
      dt.app_url IS NOT NULL
      OR dt.minidev_idea_id IS NOT NULL
      OR dt.minidev_preview_url IS NOT NULL
      OR dt.custom_slug IS NOT NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM token_apps ta WHERE ta.token_address = dt.token_address
    )
  `) as Array<{
    token_address: string;
    user_id: string;
    source: string;
    name: string;
    description: string | null;
    image_url: string | null;
    url: string;
    minidev_idea_id: string | null;
    minidev_preview_url: string | null;
    minidev_build_status: string | null;
    minidev_setup_url: string | null;
    custom_slug: string | null;
  }>;

  console.log(`[backfill-token-apps] Inserting ${rowsToInsert.length} token_apps rows...`);
  let inserted = 0;
  let skippedNoUrl = 0;
  let skippedConflict = 0;
  for (const r of rowsToInsert) {
    // Skip rows that ended up with an empty url — nothing to display. These are
    // historical junk rows; leave them for manual cleanup.
    if (!r.url) {
      console.warn(
        `[backfill-token-apps] SKIP ${r.token_address}: no displayable url (app_url and minidev_preview_url both null)`,
      );
      skippedNoUrl += 1;
      continue;
    }
    // Use RETURNING so ON CONFLICT DO NOTHING gives us an accurate count
    // instead of a lie-by-counter.
    const result = (await sql`
      INSERT INTO token_apps (
        id, token_address, added_by_user_id, source, name, description, image_url, url,
        minidev_project_id, minidev_preview_url, minidev_build_status, minidev_setup_url,
        custom_slug, is_live, is_primary, sort_order
      ) VALUES (
        ${randomUUID()}, ${r.token_address}, ${r.user_id}, ${r.source}, ${r.name},
        ${r.description}, ${r.image_url}, ${r.url}, ${r.minidev_idea_id},
        ${r.minidev_preview_url}, ${r.minidev_build_status}, ${r.minidev_setup_url},
        ${r.custom_slug}, false, true, 0
      )
      ON CONFLICT DO NOTHING
      RETURNING id
    `) as Array<{ id: string }>;
    if (result.length > 0) {
      inserted += 1;
    } else {
      skippedConflict += 1;
    }
  }
  console.log(
    `[backfill-token-apps] Done. inserted=${inserted} skipped_no_url=${skippedNoUrl} skipped_conflict=${skippedConflict}`,
  );
  console.log("[backfill-token-apps] DONE");
}

main().catch((err) => {
  console.error("[backfill-token-apps] FAILED:", err);
  process.exit(1);
});
