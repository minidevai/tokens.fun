-- Adds users.bot_launch_revoked: set true when a user disconnects their X
-- account. Past tokens keep their creator attribution, but /api/linked-wallet
-- then refuses to resolve a wallet for them (skips the deployedTokens fallback),
-- so the X-bot can no longer launch on their behalf until they reconnect X.
-- Additive and non-destructive; existing rows default to false.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bot_launch_revoked" boolean DEFAULT false NOT NULL;
