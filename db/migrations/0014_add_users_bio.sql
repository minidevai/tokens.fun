-- Builder profile bio. Free-form text the builder writes on their own
-- /profile/[walletAddress] page describing their vision, what they're
-- building, or anything else they want visible to visitors.
--
-- Additive, nullable — no backfill needed. Length is capped server-side
-- (see /api/v1/users/me/bio) at 500 chars; the column itself is TEXT so
-- we can loosen the cap later without a migration.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bio" text;
