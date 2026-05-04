CREATE TABLE IF NOT EXISTS "token_announcements" (
  "id" text PRIMARY KEY,
  "token_address" varchar(42) NOT NULL REFERENCES "deployed_tokens" ("token_address") ON DELETE CASCADE,
  "url" text NOT NULL,
  "platform" varchar(20) NOT NULL, -- 'twitter' | 'farcaster'
  "added_by_wallet" varchar(42) NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "token_announcements_token_address_idx"
  ON "token_announcements" ("token_address", "sort_order", "created_at");
