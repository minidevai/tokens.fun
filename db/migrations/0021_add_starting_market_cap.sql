-- Launch-time market cap (in ETH/WETH), computed from the pool's initial price at
-- deploy. Display-only (Tokenomics tab). Idempotent; safe to run before the code
-- deploy that begins populating it. Older rows stay NULL and render "—".
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS starting_market_cap text;
