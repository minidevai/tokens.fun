-- MINI is a Clanker token (fee-tracking audit 2026-09-30). Safe only after lib/clanker-fee-revenue.ts is removed.
UPDATE deployed_tokens SET protocol = 'clanker' WHERE lower(token_address) = '0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07';
UPDATE token_revenue_ledger SET excluded = true WHERE doppler_revenue_usd < 1;
