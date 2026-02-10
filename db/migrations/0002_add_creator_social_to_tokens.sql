-- Migration: Add creator social fields to deployed_tokens table
-- This migration adds fields to store verified creator Farcaster and Twitter accounts per token

-- Add creator_farcaster_fid column to store the verified Farcaster ID
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS creator_farcaster_fid INTEGER;

-- Add creator_farcaster_username column to store the verified Farcaster username
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS creator_farcaster_username VARCHAR(255);

-- Add creator_twitter_handle column to store the verified Twitter handle
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS creator_twitter_handle VARCHAR(255);

-- Add creator_twitter_user_id column to store the verified Twitter user ID
ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS creator_twitter_user_id VARCHAR(255);

-- Create indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_deployed_tokens_creator_farcaster_fid ON deployed_tokens(creator_farcaster_fid);
CREATE INDEX IF NOT EXISTS idx_deployed_tokens_creator_twitter_handle ON deployed_tokens(creator_twitter_handle);
