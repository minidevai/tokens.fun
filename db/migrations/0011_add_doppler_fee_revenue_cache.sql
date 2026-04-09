ALTER TABLE "deployed_tokens"
  ADD COLUMN IF NOT EXISTS "doppler_collected_fees0_raw" text DEFAULT '0',
  ADD COLUMN IF NOT EXISTS "doppler_collected_fees1_raw" text DEFAULT '0',
  ADD COLUMN IF NOT EXISTS "doppler_collected_revenue_usd" text,
  ADD COLUMN IF NOT EXISTS "doppler_collect_count" integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "doppler_last_collected_at" timestamp,
  ADD COLUMN IF NOT EXISTS "doppler_fee_last_fetched_at" timestamp;
