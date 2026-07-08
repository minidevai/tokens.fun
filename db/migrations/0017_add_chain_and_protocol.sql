-- Multi-chain support: tag every token with its chain + launch protocol.
--
-- Additive and backfilled via DEFAULT, so it is safe to apply to the shared DB
-- without breaking any running code:
--   * Existing rows immediately become chain_id=8453 / protocol='doppler', which
--     is correct (every pre-Arbitrum token is Base/Doppler).
--   * Code that never references these columns keeps working (INSERTs omit them
--     and get the default; SELECTs ignore them).
--   * `ADD COLUMN ... DEFAULT <constant>` is a metadata-only change on
--     Postgres >= 11 — no table rewrite, no meaningful lock.
--   * `IF NOT EXISTS` makes it idempotent / safe to re-run.
--
-- protocol values: 'doppler' (Base launches) | 'clanker' (Arbitrum launches)
--                  | 'external' (imported tokens we didn't launch).
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS chain_id INTEGER NOT NULL DEFAULT 8453;
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS protocol VARCHAR(20) NOT NULL DEFAULT 'doppler';
