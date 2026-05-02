/**
 * Backfill users.avatar_url for every creator on the platform.
 *
 * For each user that has deployed a token AND has no avatar_url yet, we look up
 * a profile photo via lib/social-profile.ts (Warpcast for Farcaster, unavatar.io
 * HEAD probe for X) using the creator handles attached to that user's tokens,
 * then write the resolved URL to users.avatar_url.
 *
 * This eliminates the render-time-only fetch failure mode where a transient
 * unavatar HEAD probe failure caused the avatar to fall through to token
 * fallbacks (the bug fixed alongside this script).
 *
 * Usage:
 *   npx tsx scripts/backfill-creator-avatars.ts            (dry-run)
 *   npx tsx scripts/backfill-creator-avatars.ts --apply    (commit writes)
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";
import { getSocialProfile } from "../lib/social-profile";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local"), override: true });

const APPLY = process.argv.includes("--apply");
const sql = neon(process.env.DATABASE_URL!);

type Row = {
  user_id: string;
  display_name: string | null;
  twitter_handle: string | null;
  farcaster_username: string | null;
};

async function main() {
  const rows = (await sql`
    SELECT
      u.id AS user_id,
      u.display_name,
      MAX(t.creator_twitter_handle)     AS twitter_handle,
      MAX(t.creator_farcaster_username) AS farcaster_username
    FROM users u
    JOIN deployed_tokens t ON t.user_id = u.id
    WHERE (u.avatar_url IS NULL OR u.avatar_url = '')
      AND (
        (t.creator_twitter_handle     IS NOT NULL AND t.creator_twitter_handle     <> '') OR
        (t.creator_farcaster_username IS NOT NULL AND t.creator_farcaster_username <> '')
      )
    GROUP BY u.id, u.display_name
  `) as Row[];

  console.log(`mode: ${APPLY ? "APPLY" : "DRY-RUN"}`);
  console.log(`candidates: ${rows.length}`);

  let resolved = 0;
  let unresolved = 0;
  let written = 0;

  // Warpcast returns this URL as the "pfp" for any Farcaster user that has not
  // set a custom avatar — it's a generic gray placeholder. Treat it as no
  // avatar so the UI's gradient+initial fallback renders instead.
  const FARCASTER_DEFAULT = "https://farcaster.xyz/avatar.png";
  const isReal = (u?: string | null): u is string =>
    !!u && u !== FARCASTER_DEFAULT;

  for (const row of rows) {
    const profile = await getSocialProfile(row.farcaster_username, row.twitter_handle);
    const farcasterUrl = profile?.farcaster?.avatarUrl;
    const twitterUrl = profile?.twitter?.avatarUrl;
    // Prefer a real Farcaster pfp; if Farcaster only returned the default
    // placeholder, fall through to Twitter rather than storing the placeholder.
    const url =
      (isReal(farcasterUrl) ? farcasterUrl : undefined) ??
      (isReal(twitterUrl) ? twitterUrl : undefined);
    const handle = row.farcaster_username || row.twitter_handle;

    if (!url) {
      unresolved++;
      console.log(`  - ${row.user_id} (@${handle}): no avatar resolved (skip)`);
      continue;
    }

    resolved++;
    console.log(`  + ${row.user_id} (@${handle}): ${url}`);

    if (APPLY) {
      await sql`UPDATE users SET avatar_url = ${url}, updated_at = NOW() WHERE id = ${row.user_id}`;
      written++;
    }
  }

  console.log("");
  console.log(`resolved:   ${resolved}`);
  console.log(`unresolved: ${unresolved}`);
  console.log(`written:    ${written}${APPLY ? "" : " (dry-run; rerun with --apply)"}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
