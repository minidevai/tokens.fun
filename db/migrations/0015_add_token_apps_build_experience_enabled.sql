-- Adds token_apps.build_experience_enabled — a per-app gate for the new
-- chat-style build experience added 2026-05.
--
-- True only for apps created via the new flow (POST /api/save-idea sets
-- this on insert path it owns, and the webhook path also sets it true on
-- new tokenApps row creation). Existing rows stay false so legacy
-- form-only apps don't surface the Continue Building button or expose
-- the new /app/[appId]/build page to their creators.
--
-- Additive, NOT NULL with DEFAULT false. No backfill needed; the default
-- handles all existing rows in one statement, and Postgres adds
-- non-volatile-default columns without a table rewrite.

ALTER TABLE "token_apps"
  ADD COLUMN IF NOT EXISTS "build_experience_enabled" boolean DEFAULT false NOT NULL;
