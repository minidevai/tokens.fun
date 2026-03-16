ALTER TABLE "deployed_tokens" ADD COLUMN "token_source" varchar(20) DEFAULT 'minidev';
ALTER TABLE "deployed_tokens" ADD COLUMN "app_url" text;
ALTER TABLE "deployed_tokens" ADD COLUMN "dune_query_ids" jsonb;
ALTER TABLE "deployed_tokens" ADD COLUMN "dune_revenue_cached" text;
ALTER TABLE "deployed_tokens" ADD COLUMN "dune_last_fetched_at" timestamp;
