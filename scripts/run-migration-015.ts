/**
 * Migration 015: add token_apps.build_experience_enabled
 *
 * Per-app gate for the new chat-style build experience (added 2026-05).
 * True only for apps created via the new flow; legacy form-only apps
 * stay false so they don't see the Continue Building button or get
 * exposed to /app/[appId]/build.
 *
 * Apply via:
 *   npx tsx scripts/run-migration-015.ts
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local") });

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  console.log("Running migration 015: add token_apps.build_experience_enabled...");

  await sql`
    ALTER TABLE "token_apps"
      ADD COLUMN IF NOT EXISTS "build_experience_enabled" boolean DEFAULT false NOT NULL
  `;

  // Sanity check: read back the column count for build_experience_enabled to
  // confirm the column exists.
  const rows = await sql`
    SELECT column_name, data_type, column_default
    FROM information_schema.columns
    WHERE table_name = 'token_apps' AND column_name = 'build_experience_enabled'
  `;
  if (rows.length === 0) {
    throw new Error("Column not found after migration");
  }
  console.log("Verified column:", rows[0]);
  console.log("Done.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
