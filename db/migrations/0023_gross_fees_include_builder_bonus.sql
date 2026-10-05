-- v2.5: EarnKit's builder-bonus slot (role = 'builder_bonus') is part of the coin's gross LP fees
-- (all reward slots sum to the post-protocol-cut pool, same invariant as every other slot) but is
-- NOT platform revenue and NOT the MINI buyback — those views already exclude it by construction
-- (they filter on role = 'platform' / 'creator' / 'mini_buyback' / 'referrer' specifically) and are
-- left unchanged. Only v_gross_fees_daily's role list needed the addition.
-- Idempotent: CREATE OR REPLACE VIEW, safe to run before or after the code deploy, any number of times.
CREATE OR REPLACE VIEW v_gross_fees_daily AS
  SELECT (block_time AT TIME ZONE 'UTC')::date AS day, chain_id, protocol,
         COALESCE(SUM(usd_at_earn), 0) AS usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced
    FROM fee_events
   WHERE role IN ('platform', 'creator', 'mini_buyback', 'referrer', 'gross', 'builder_bonus')
     AND NOT (protocol = 'doppler' AND role = 'platform')
   GROUP BY 1, 2, 3;
