-- Add token_source column to track where a token was deployed from ('minidev' or 'external')
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS token_source VARCHAR(20) DEFAULT 'minidev';
