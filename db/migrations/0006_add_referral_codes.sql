CREATE TABLE "referral_codes" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "code" varchar(20) NOT NULL,
  "wallet_address" varchar(42) NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "referral_codes_code_unique" UNIQUE("code")
);

ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "deployed_tokens" ADD COLUMN IF NOT EXISTS "referral_code" varchar(20);
ALTER TABLE "deployed_tokens" ADD COLUMN IF NOT EXISTS "referrer_wallet" varchar(42);
