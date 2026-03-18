-- Seed MINI token (minidev's native token, deployed on Clanker)
-- This is a one-time migration to add the platform token to the database

-- 1. Insert platform user for the MINI deployer
INSERT INTO users (id, wallet_address, display_name, created_at, updated_at)
VALUES (
  'mini-deployer',
  '0xec3053139ce1470f43b4f1450f3290f6ef06009b',
  'jenil',
  '2025-11-13T00:00:00Z',
  NOW()
)
ON CONFLICT (wallet_address) DO NOTHING;

-- 2. Get the user ID (might be existing or newly created)
-- Use a CTE to handle both cases
WITH deployer AS (
  SELECT id FROM users WHERE wallet_address = '0xec3053139ce1470f43b4f1450f3290f6ef06009b' LIMIT 1
)
INSERT INTO deployed_tokens (
  id,
  user_id,
  token_address,
  name,
  symbol,
  decimals,
  total_supply,
  tx_hash,
  deployer_address,
  token_admin,
  image_url,
  description,
  social_media_urls,
  pool_id,
  fee_type,
  paired_token,
  is_agent_token,
  is_verified,
  is_active,
  token_source,
  context_interface,
  creator_farcaster_username,
  creator_farcaster_fid,
  deployed_at,
  created_at,
  updated_at
)
SELECT
  'mini-token-seed',
  deployer.id,
  '0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07',
  'minidev',
  'MINI',
  18,
  '100000000000000000000000000000',
  '0x8f8cc2cb5de1ef98165ce7ca47ece28fbcde22aa18d6ec7833186d1bfaacd520',
  '0xec3053139ce1470f43b4f1450f3290f6ef06009b',
  '0x749565C3e1e96d7944680e684e005Ca20e0BdAb3',
  'https://turquoise-blank-swallow-685.mypinata.cloud/ipfs/bafkreiazfqakcwprp4qsaorqcf2qjsmiugjj3mg4nkezj3kqodwwl2qq24',
  'Minidev is an AI agent for building Farcaster mini apps, allowing non-technical creators to develop, edit, and launch web3 applications through natural language.',
  '[{"platform":"website","url":"https://minidev.fun"},{"platform":"twitter","url":"https://x.com/minidevfun"}]'::jsonb,
  '0xfed529a05983c16caaa2337cd9304997f76fba3e525a4af38c77deb30ac9574d',
  'dynamic',
  '0x4200000000000000000000000000000000000006',
  false,
  true,
  true,
  'minidev',
  'Clanker',
  'jenil',
  3776,
  '2025-11-13T00:00:00Z',
  '2025-11-13T00:00:00Z',
  NOW()
FROM deployer
ON CONFLICT (token_address) DO NOTHING;
