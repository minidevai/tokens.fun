ALTER TABLE "deployed_tokens" ADD COLUMN IF NOT EXISTS "custom_slug" text UNIQUE;
