-- Add dune_revenue_column to store which column in the user's Dune query holds their revenue value
ALTER TABLE "deployed_tokens" ADD COLUMN IF NOT EXISTS "dune_revenue_column" text;
