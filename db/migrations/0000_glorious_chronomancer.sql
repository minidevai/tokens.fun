CREATE TABLE "deployed_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token_address" varchar(42) NOT NULL,
	"name" varchar(255) NOT NULL,
	"symbol" varchar(20) NOT NULL,
	"tx_hash" varchar(66) NOT NULL,
	"deployer_address" varchar(42) NOT NULL,
	"user_wallet_address" varchar(42) NOT NULL,
	"image_url" text,
	"description" text,
	"social_media_urls" jsonb,
	"dev_buy_eth_amount" text,
	"vault_percentage" text,
	"vault_lockup_days" text,
	"context_platform" varchar(50),
	"context_message_id" text,
	"context_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "deployed_tokens_token_address_unique" UNIQUE("token_address")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"wallet_address" varchar(42) NOT NULL,
	"email" varchar(255),
	"privy_did" text,
	"display_name" varchar(255),
	"avatar_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"last_login_at" timestamp,
	CONSTRAINT "users_wallet_address_unique" UNIQUE("wallet_address"),
	CONSTRAINT "users_privy_did_unique" UNIQUE("privy_did")
);
--> statement-breakpoint
ALTER TABLE "deployed_tokens" ADD CONSTRAINT "deployed_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;