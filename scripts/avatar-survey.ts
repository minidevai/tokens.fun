/**
 * Read-only diagnostic: how many distinct X / Farcaster creators are on the
 * platform, and how many of their linked users rows already have an avatar_url.
 * No writes. Run with: npx tsx scripts/avatar-survey.ts
 */
import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });
dotenv.config({ path: resolve(process.cwd(), ".env.local"), override: true });

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  const [
    tokensWithTwitter,
    distinctTwitter,
    distinctFarcaster,
    usersTotal,
    usersWithAvatar,
    creatorUsersTotal,
    creatorUsersWithAvatar,
    tusharUser,
    tusharTokens,
  ] = await Promise.all([
    sql`SELECT COUNT(*)::int AS n FROM deployed_tokens WHERE creator_twitter_handle IS NOT NULL AND creator_twitter_handle <> ''`,
    sql`SELECT COUNT(DISTINCT lower(creator_twitter_handle))::int AS n FROM deployed_tokens WHERE creator_twitter_handle IS NOT NULL AND creator_twitter_handle <> ''`,
    sql`SELECT COUNT(DISTINCT lower(creator_farcaster_username))::int AS n FROM deployed_tokens WHERE creator_farcaster_username IS NOT NULL AND creator_farcaster_username <> ''`,
    sql`SELECT COUNT(*)::int AS n FROM users`,
    sql`SELECT COUNT(*)::int AS n FROM users WHERE avatar_url IS NOT NULL AND avatar_url <> ''`,
    sql`SELECT COUNT(DISTINCT u.id)::int AS n FROM users u JOIN deployed_tokens t ON t.user_id = u.id`,
    sql`SELECT COUNT(DISTINCT u.id)::int AS n FROM users u JOIN deployed_tokens t ON t.user_id = u.id WHERE u.avatar_url IS NOT NULL AND u.avatar_url <> ''`,
    sql`SELECT id, wallet_address, display_name, twitter_handle, avatar_url FROM users WHERE lower(twitter_handle) = 'tusharlogg' LIMIT 5`,
    sql`SELECT token_address, name, symbol, image_url, creator_twitter_handle, creator_farcaster_username, user_id FROM deployed_tokens WHERE lower(creator_twitter_handle) = 'tusharlogg' LIMIT 5`,
  ]);

  console.log("=== Platform creator-avatar survey ===");
  console.log(JSON.stringify({
    deployedTokensWithTwitter: tokensWithTwitter[0].n,
    distinctTwitterHandles: distinctTwitter[0].n,
    distinctFarcasterUsernames: distinctFarcaster[0].n,
    usersTotal: usersTotal[0].n,
    usersWithAvatar: usersWithAvatar[0].n,
    creatorUsersTotal: creatorUsersTotal[0].n,
    creatorUsersWithAvatar: creatorUsersWithAvatar[0].n,
  }, null, 2));
  console.log("\n=== tusharlogg user row ===");
  console.log(JSON.stringify(tusharUser, null, 2));
  console.log("\n=== tusharlogg tokens ===");
  console.log(JSON.stringify(tusharTokens, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
