-- First-class agents: introduce `agents` and `agent_apps`.
--
-- Mirrors the deployed_tokens + token_apps pair, but for AI agents. Each agent
-- owns exactly one coin (deployed_tokens) referenced by token_address, and
-- 0..N agent_apps it has built. Agent-specific config (x402 split address,
-- revenue wallet, buyback, skills) lives on `agents` so the token row stays
-- purely on-chain data.
--
-- Schema only. New agents only — existing deployed_tokens.is_agent_token rows
-- are intentionally NOT backfilled. All idempotent (IF NOT EXISTS) for safe
-- re-runs and rollback.

CREATE TABLE IF NOT EXISTS "agents" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "token_address" varchar(42) NOT NULL UNIQUE REFERENCES "deployed_tokens"("token_address") ON DELETE cascade,
  "name" varchar(255) NOT NULL,
  "symbol" varchar(20),
  "image_url" text,
  "description" text,
  "creator_farcaster_fid" integer,
  "creator_farcaster_username" varchar(255),
  "creator_twitter_handle" varchar(255),
  "creator_twitter_user_id" varchar(255),
  "revenue_wallet_address" varchar(42),
  "split_address" varchar(42),
  "buyback_enabled" boolean DEFAULT false NOT NULL,
  "buyback_percent" integer DEFAULT 0 NOT NULL,
  "buyback_wallet_address" varchar(42),
  "buyback_config_id" text,
  "skills" jsonb,
  "autonomous_build" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "is_featured" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "agents_user_id_idx" ON "agents" ("user_id");

CREATE TABLE IF NOT EXISTS "agent_apps" (
  "id" text PRIMARY KEY,
  "agent_id" text NOT NULL REFERENCES "agents"("id") ON DELETE cascade,
  "added_by_user_id" text NOT NULL REFERENCES "users"("id") ON DELETE restrict,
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
  "is_live" boolean DEFAULT false NOT NULL,
  "is_primary" boolean DEFAULT false NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "dune_query_ids" jsonb,
  "dune_revenue_column" text,
  "cached_revenue_usd" text,
  "dune_last_fetched_at" timestamp,
  "build_experience_enabled" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "agent_apps_agent_id_sort_idx" ON "agent_apps" ("agent_id", "sort_order");

-- One primary app per agent (partial unique). Must NOT be DEFERRABLE — the
-- PATCH isPrimary flip relies on statement-boundary enforcement, same as
-- token_apps.one_primary_per_token.
CREATE UNIQUE INDEX IF NOT EXISTS "one_primary_per_agent" ON "agent_apps" ("agent_id") WHERE "is_primary" = true;
