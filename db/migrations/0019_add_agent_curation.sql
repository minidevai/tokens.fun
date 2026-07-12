-- TOK-37 agent curation. Additive and non-destructive.
--
-- token_apps.display_status: how the app appears in the coin/agent page's
-- Agent Activity showcase — 'active' (default), 'featured' (surfaced first),
-- 'deprecated' (own dimmed section), 'hidden' (excluded). Ordering within a
-- status still uses sort_order. Distinct from is_primary (hero iframe).
ALTER TABLE "token_apps"
  ADD COLUMN IF NOT EXISTS "display_status" varchar(20) DEFAULT 'active' NOT NULL;

-- Guard the allowed values. IF NOT EXISTS on constraints isn't supported, so
-- add it only when missing.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'token_apps_display_status_check'
  ) THEN
    ALTER TABLE "token_apps"
      ADD CONSTRAINT "token_apps_display_status_check"
      CHECK ("display_status" IN ('active', 'featured', 'deprecated', 'hidden'));
  END IF;
END $$;

-- agents branding: short tagline + external links shown in the Agent Activity
-- header (avatar reuses agents.image_url). Written by the owner or agent mk_ key.
ALTER TABLE "agents" ADD COLUMN IF NOT EXISTS "tagline" varchar(255);
ALTER TABLE "agents" ADD COLUMN IF NOT EXISTS "links" jsonb;
