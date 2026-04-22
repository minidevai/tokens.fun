/**
 * Seed the minidev brand token with multiple apps for the first
 * multi-app demo on tokens.fun.
 *
 * Preconditions:
 *   1. Migration 0012 applied (token_apps table exists).
 *   2. scripts/backfill-token-apps.ts has been run (the token's existing
 *      appUrl / minidev fields are already migrated into token_apps as a
 *      primary row). If the primary row isn't present, this script will
 *      create one from the legacy fields so the demo still works.
 *
 * Usage:
 *   MINIDEV_TOKEN=0xabc...                \
 *   NEW_APP_URL=https://yourapp.example   \
 *   NEW_APP_NAME="Your App Name"          \
 *   NEW_APP_IMAGE=https://cdn.../icon.png \
 *   NEW_APP_DESCRIPTION="Short blurb"     \
 *   npx tsx scripts/seed-minidev-demo.ts --apply
 *
 * Dry-run (default, prints what it WOULD do):
 *   MINIDEV_TOKEN=0x... NEW_APP_URL=... NEW_APP_NAME=... npx tsx scripts/seed-minidev-demo.ts
 *
 * Idempotent: re-running skips rows that already exist (keyed by url).
 */

import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";
import { randomUUID } from "crypto";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local"), override: true });

const APPLY = process.argv.includes("--apply");
const TOKEN = process.env.MINIDEV_TOKEN?.trim().toLowerCase();
const APP_URL = process.env.NEW_APP_URL?.trim();
const APP_NAME = process.env.NEW_APP_NAME?.trim();
const APP_IMAGE = process.env.NEW_APP_IMAGE?.trim() || null;
const APP_DESC = process.env.NEW_APP_DESCRIPTION?.trim() || null;

const DATABASE_URL = process.env.DATABASE_URL;

function fail(msg: string): never {
  console.error(`[seed-minidev-demo] ${msg}`);
  process.exit(1);
}

function validateHttpsUrl(u: string, label: string) {
  try {
    const p = new URL(u);
    if (p.protocol !== "https:" && p.protocol !== "http:") {
      fail(`${label} must be http(s): got ${u}`);
    }
    if (!p.hostname) fail(`${label} has no hostname: ${u}`);
  } catch {
    fail(`${label} is not a valid URL: ${u}`);
  }
}

if (!DATABASE_URL) fail("DATABASE_URL must be set");
if (!TOKEN) fail("MINIDEV_TOKEN env var required (the token contract address)");
if (!APP_URL) fail("NEW_APP_URL env var required");
if (!APP_NAME) fail("NEW_APP_NAME env var required");
validateHttpsUrl(APP_URL, "NEW_APP_URL");
if (APP_IMAGE) validateHttpsUrl(APP_IMAGE, "NEW_APP_IMAGE");
if (!/^0x[0-9a-f]{40}$/i.test(TOKEN)) {
  fail(`MINIDEV_TOKEN must be a 0x-prefixed 40-char hex address, got ${TOKEN}`);
}

const sql = neon(DATABASE_URL);

async function main() {
  const mode = APPLY ? "APPLY" : "DRY-RUN";
  console.log(`[seed-minidev-demo] Running in ${mode} mode`);
  console.log(`[seed-minidev-demo] Target token: ${TOKEN}`);

  // 1. Confirm the token exists and fetch its metadata.
  const [token] = (await sql`
    SELECT token_address, user_id, name, image_url, description, app_url,
           minidev_idea_id, minidev_preview_url, minidev_build_status,
           minidev_setup_url, custom_slug
    FROM deployed_tokens
    WHERE lower(token_address) = ${TOKEN!}
    LIMIT 1
  `) as Array<{
    token_address: string;
    user_id: string;
    name: string;
    image_url: string | null;
    description: string | null;
    app_url: string | null;
    minidev_idea_id: string | null;
    minidev_preview_url: string | null;
    minidev_build_status: string | null;
    minidev_setup_url: string | null;
    custom_slug: string | null;
  }>;

  if (!token) {
    fail(`token ${TOKEN} not found in deployed_tokens`);
  }
  console.log(
    `[seed-minidev-demo] Found token "${token.name}" (owner userId=${token.user_id})`,
  );

  // 2. Check current token_apps state for this token.
  const existing = (await sql`
    SELECT id, source, name, url, is_primary, sort_order
    FROM token_apps
    WHERE lower(token_address) = ${TOKEN!}
    ORDER BY is_primary DESC, sort_order ASC
  `) as Array<{
    id: string;
    source: string;
    name: string;
    url: string;
    is_primary: boolean;
    sort_order: number;
  }>;
  console.log(
    `[seed-minidev-demo] Existing token_apps rows: ${existing.length}`,
    existing.map((e) => `${e.is_primary ? "*" : " "} ${e.name} (${e.url})`).join("\n    "),
  );

  // 3. Plan: ensure primary exists, then append secondary.
  const hasPrimary = existing.some((e) => e.is_primary);
  const alreadyHasNewUrl = existing.some((e) => e.url === APP_URL);

  if (!hasPrimary && !token.app_url && !token.minidev_preview_url) {
    fail(
      `token ${TOKEN} has no primary app (neither token_apps nor deployed_tokens.app_url/minidev_preview_url) — backfill first or pick a different token`,
    );
  }
  if (alreadyHasNewUrl) {
    console.log(
      `[seed-minidev-demo] A row for ${APP_URL} already exists — nothing to do`,
    );
    return;
  }

  const planSteps: string[] = [];
  if (!hasPrimary) {
    planSteps.push(
      `INSERT primary token_apps row (carry over ${token.app_url ? "app_url" : "minidev_preview_url"} from deployed_tokens)`,
    );
  }
  planSteps.push(
    `INSERT secondary token_apps row name="${APP_NAME}" url=${APP_URL} sort_order=${existing.filter((e) => !e.is_primary).length + 1}`,
  );
  console.log(`[seed-minidev-demo] Plan:\n  ${planSteps.join("\n  ")}`);

  if (!APPLY) {
    console.log("[seed-minidev-demo] Dry-run complete. Re-run with --apply.");
    return;
  }

  // 4. Insert primary first if needed.
  if (!hasPrimary) {
    const primaryUrl = token.app_url || token.minidev_preview_url || "";
    const source = token.minidev_idea_id ? "minidev" : "external";
    await sql`
      INSERT INTO token_apps (
        id, token_address, added_by_user_id, source, name, description, image_url, url,
        minidev_project_id, minidev_preview_url, minidev_build_status, minidev_setup_url,
        custom_slug, is_live, is_primary, sort_order
      ) VALUES (
        ${randomUUID()}, ${token.token_address}, ${token.user_id}, ${source},
        ${token.name}, ${token.description}, ${token.image_url}, ${primaryUrl},
        ${token.minidev_idea_id}, ${token.minidev_preview_url},
        ${token.minidev_build_status}, ${token.minidev_setup_url},
        ${token.custom_slug}, false, true, 0
      )
      ON CONFLICT DO NOTHING
    `;
    console.log("[seed-minidev-demo] Primary row inserted");
  }

  // 5. Insert the new secondary app.
  const secondarySort =
    existing.filter((e) => !e.is_primary).length + (hasPrimary ? 1 : 1);
  await sql`
    INSERT INTO token_apps (
      id, token_address, added_by_user_id, source, name, description, image_url, url,
      is_live, is_primary, sort_order
    ) VALUES (
      ${randomUUID()}, ${token.token_address}, ${token.user_id}, 'external',
      ${APP_NAME!}, ${APP_DESC}, ${APP_IMAGE}, ${APP_URL!},
      false, false, ${secondarySort}
    )
  `;
  console.log(
    `[seed-minidev-demo] Secondary row inserted: "${APP_NAME}" (${APP_URL})`,
  );
  console.log("[seed-minidev-demo] DONE — refresh the coin page to see the gallery.");
}

main().catch((err) => {
  console.error("[seed-minidev-demo] FAILED:", err);
  process.exit(1);
});
