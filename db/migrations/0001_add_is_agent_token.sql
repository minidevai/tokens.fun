-- Migration: Add is_agent_token field to deployed_tokens table
-- This migration adds a boolean field to distinguish agent tokens from app tokens

-- Add is_agent_token column with default value of false
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS is_agent_token BOOLEAN DEFAULT false;

-- Create an index on is_agent_token for faster filtering
CREATE INDEX IF NOT EXISTS idx_deployed_tokens_is_agent_token ON deployed_tokens(is_agent_token);

-- Create a composite index for querying agent tokens by user
CREATE INDEX IF NOT EXISTS idx_deployed_tokens_user_agent_token ON deployed_tokens(user_id, is_agent_token);
