-- Multi-app tokens: introduce token_apps table so one token can link to many apps.
--
-- Design doc: ~/.gstack/projects/minidev-mobile/earnkit-unknown-design-20260421-192006.md
--
-- This migration creates the schema only. Data backfill (copying existing 1:1 app
-- fields from deployed_tokens into token_apps rows) is a separate one-off script
-- at scripts/backfill-token-apps.ts, run manually post-deploy. The legacy columns
-- on deployed_tokens stay in place for rollback safety and are dropped by a later
-- cleanup migration once reads are confirmed to come from token_apps.

CREATE TABLE IF NOT EXISTS "token_apps" (
  "id" text PRIMARY KEY,
  "token_address" varchar(42) NOT NULL REFERENCES "deployed_tokens" ("token_address") ON DELETE CASCADE,
  "added_by_user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE RESTRICT,

  "source" varchar(20) NOT NULL,

  "name" varchar(255) NOT NULL,
  "description" text,
  "image_url" text,
  "url" text NOT NULL,

  "minidev_project_id" text UNIQUE,
  "minidev_preview_url" text,
  "minidev_build_status" varchar(20),
  "minidev_setup_url" text,
  "custom_slug" text UNIQUE,

  "is_live" boolean NOT NULL DEFAULT false,

  "is_primary" boolean NOT NULL DEFAULT false,
  "sort_order" integer NOT NULL DEFAULT 0,

  "dune_query_ids" jsonb,
  "dune_revenue_column" text,
  "cached_revenue_usd" text,
  "dune_last_fetched_at" timestamp,

  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

-- List all apps for a token, ordered by display preference.
CREATE INDEX IF NOT EXISTS "token_apps_token_address_sort_idx"
  ON "token_apps" ("token_address", "sort_order");

-- One primary app per token. Partial unique index so non-primary rows are
-- unconstrained. NOT deferrable — the PATCH isPrimary flip relies on
-- statement-boundary enforcement for the two-step flip-false-then-flip-true
-- transaction to commit cleanly.
CREATE UNIQUE INDEX IF NOT EXISTS "one_primary_per_token"
  ON "token_apps" ("token_address")
  WHERE "is_primary" = true;
