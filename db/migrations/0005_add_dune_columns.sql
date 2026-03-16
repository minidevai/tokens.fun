-- Add Dune revenue tracking columns to deployed_tokens
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS dune_query_ids JSONB;
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS dune_revenue_cached TEXT;
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS dune_last_fetched_at TIMESTAMP;
