-- Per-token buyback wallet provisioned at creation via earnkit.
--
-- buyback_wallet_address: address of the dedicated Turnkey wallet for this
--   token's buyback. Set as a Doppler beneficiary so fee revenue (WETH) lands
--   here directly via StreamableFeesLockerV2. The earnkit shared-split worker
--   monitors the wallet, swaps WETH -> this token, and burns. Null for tokens
--   deployed before this feature shipped (legacy tokens still use the shared
--   static buyback wallet).
--
-- buyback_config_id: opaque foreign reference to earnkit's
--   SharedSplitBuybackConfig.id. Earnkit is a separate database, so this is
--   stored as plain text without an FK constraint.
--
-- buyback_percent: share of total LP fees routed to the buyback wallet
--   (absolute %, not a ratio of the creator's slice). Default 10% matches the
--   pre-existing static-buyback share. Immutable per-token after deployment
--   because Doppler beneficiaries are baked into StreamableFeesLockerV2 at
--   deploy time — surfaced to the UI as a permanent "cannot be changed" lock.
--
-- All three columns are additive and nullable / defaulted. No backfill: legacy
-- tokens leave buyback_wallet_address and buyback_config_id NULL, which the
-- code treats as "no per-token buyback configured."

ALTER TABLE "deployed_tokens"
  ADD COLUMN IF NOT EXISTS "buyback_wallet_address" varchar(42),
  ADD COLUMN IF NOT EXISTS "buyback_config_id" text,
  ADD COLUMN IF NOT EXISTS "buyback_percent" integer DEFAULT 10;
