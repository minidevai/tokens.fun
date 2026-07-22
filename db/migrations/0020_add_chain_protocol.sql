-- ⚠️ DEPLOY ORDER — APPLY THIS BEFORE SHIPPING THE clanker-migration CODE ⚠️
-- Hot Doppler paths (collect-fees cron, public /api/pool-info) reference the new
-- `protocol`/`chain_id` columns. If the code deploys before these columns exist,
-- those endpoints 500 for EXISTING tokens until the migration runs. Apply via
-- `npm run db:push` (schema.ts is the source of truth) or run this SQL, THEN deploy.
--
-- Clanker migration: per-token launch-protocol discriminator.
--
-- There will be no new Doppler tokens. New launches deploy via Clanker v4 on
-- Base and write protocol = 'clanker'; every existing row is a Doppler/Base
-- token. Read/fee-collection/admin paths branch on `protocol`:
--   - 'doppler' rows keep the frozen Doppler code (StreamableFeesLockerV2, etc.)
--   - 'clanker' rows use the Clanker fee-conversion locker + claim path.
--
-- chain_id: EVM chain the token lives on. Every existing token is on Base.
-- protocol: launch protocol. Both columns are additive with defaults, so the
--   ALTERs backfill every existing row to Base/Doppler automatically — no
--   separate backfill script, no snapshot of legacy addresses to maintain.

ALTER TABLE "deployed_tokens" ADD COLUMN IF NOT EXISTS "chain_id" integer NOT NULL DEFAULT 8453;
ALTER TABLE "deployed_tokens" ADD COLUMN IF NOT EXISTS "protocol" varchar(20) NOT NULL DEFAULT 'doppler';
