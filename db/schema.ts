import { pgTable, text, timestamp, varchar, jsonb, boolean, integer, bigint, doublePrecision, uniqueIndex, index, smallint, numeric, primaryKey } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// Users table - stores Privy authenticated users
export const users = pgTable("users", {
  id: text("id").primaryKey(), // Privy user ID
  walletAddress: varchar("wallet_address", { length: 42 }).notNull().unique(),
  email: varchar("email", { length: 255 }),
  
  // Privy metadata
  privyDid: text("privy_did").unique(),
  
  // User info
  displayName: varchar("display_name", { length: 255 }),
  avatarUrl: text("avatar_url"),
  // Free-form builder bio / vision. Rendered on /profile/[walletAddress].
  // Set via PATCH /api/v1/users/me/bio by the signed-in user; max 500 chars
  // enforced at the API layer.
  bio: text("bio"),

  // Linked social accounts
  twitterHandle: varchar("twitter_handle", { length: 255 }),
  twitterUserId: varchar("twitter_user_id", { length: 255 }),
  // Set true when the user explicitly disconnects X. Past tokens keep their
  // attribution, but the X-bot must NOT launch on their behalf — linked-wallet
  // skips the deployedTokens fallback for revoked users. Reset to false when they
  // reconnect X via /api/link-twitter.
  botLaunchRevoked: boolean("bot_launch_revoked").default(false).notNull(),

  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  lastLoginAt: timestamp("last_login_at"),
});

// Deployed tokens table - comprehensive schema for ClankerV4 tokens
export const deployedTokens = pgTable("deployed_tokens", {
  id: text("id").primaryKey(),
  
  // Foreign key to users table
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  
  // ============================================================================
  // Core Token Info (immutable on-chain data)
  // ============================================================================
  tokenAddress: varchar("token_address", { length: 42 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  symbol: varchar("symbol", { length: 20 }).notNull(),
  decimals: integer("decimals").default(18).notNull(),
  totalSupply: text("total_supply"), // stored as string for precision

  // ============================================================================
  // Launch protocol & chain (migration discriminator)
  // ============================================================================
  // Every existing row backfills to Base/Doppler. New launches write chain 8453 + "clanker".
  // Read/fee/admin paths branch on `protocol`; there will be no new Doppler tokens.
  chainId: integer("chain_id").notNull().default(8453),
  protocol: varchar("protocol", { length: 20 }).notNull().default("doppler"), // "doppler" | "clanker"

  // ============================================================================
  // Deployment Transaction Info
  // ============================================================================
  txHash: varchar("tx_hash", { length: 66 }).notNull(),
  blockNumber: bigint("block_number", { mode: "bigint" }),
  deployerAddress: varchar("deployer_address", { length: 42 }).notNull(), // gas payer
  tokenAdmin: varchar("token_admin", { length: 42 }).notNull(), // token admin (fee recipient)
  originalAdmin: varchar("original_admin", { length: 42 }), // original admin if transferred
  
  // ============================================================================
  // Token Metadata (stored on-chain, can be updated by admin)
  // ============================================================================
  imageUrl: text("image_url"),
  description: text("description"),
  metadata: text("metadata"), // raw metadata JSON string from chain
  socialMediaUrls: jsonb("social_media_urls").$type<{platform: string; url: string}[]>(),
  
  // ============================================================================
  // Pool & Liquidity Configuration
  // ============================================================================
  pairedToken: varchar("paired_token", { length: 42 }).default("0x4200000000000000000000000000000000000006"), // WETH on Base
  poolId: varchar("pool_id", { length: 66 }), // Uniswap V4 pool ID
  poolHook: varchar("pool_hook", { length: 42 }), // Hook contract address
  locker: varchar("locker", { length: 42 }), // Fee locker contract
  
  // ============================================================================
  // Fee Configuration
  // ============================================================================
  feeType: varchar("fee_type", { length: 20 }).default("dynamic"), // "static" or "dynamic"
  feeConfig: jsonb("fee_config").$type<{
    // Static fee
    staticFee?: number;
    // Dynamic fee params
    clankerFee?: number;
    pairedFee?: number;
    baseFee?: number;
    maxFee?: number;
    referenceTickFilterPeriod?: number;
    resetPeriod?: number;
    resetTickFilter?: number;
    feeControlNumerator?: number;
    decayFilterBps?: number;
  }>(),
  
  // Reward recipients configuration
  rewardRecipients: jsonb("reward_recipients").$type<{
    recipient: string;
    admin: string;
    bps: number;
  }[]>(),
  
  // ============================================================================
  // MEV Protection
  // ============================================================================
  mevModule: varchar("mev_module", { length: 42 }),
  mevProtectionType: varchar("mev_protection_type", { length: 30 }), // "none", "blockDelay", "timeDelay", "sniperAuctionV0", "sniperAuctionV2"
  
  // ============================================================================
  // Extensions
  // ============================================================================
  extensions: jsonb("extensions").$type<string[]>(), // Array of extension contract addresses
  extensionsSupply: text("extensions_supply"), // Total supply allocated to extensions
  
  // Vault extension
  vaultAddress: varchar("vault_address", { length: 42 }),
  vaultPercentage: integer("vault_percentage"), // 1-100
  vaultLockupSeconds: integer("vault_lockup_seconds"),
  vaultVestingSeconds: integer("vault_vesting_seconds"),

  // Launch-time market cap in ETH (WETH), computed from the pool's initial price
  // at deploy. Stored as text for precision; display-only. Null for older rows.
  startingMarketCapEth: text("starting_market_cap"),

  // Dev buy extension
  devBuyEthAmount: text("dev_buy_eth_amount"),
  devBuyRecipient: varchar("dev_buy_recipient", { length: 42 }),
  
  // ============================================================================
  // Context & Tracking
  // ============================================================================
  context: text("context"), // raw context JSON from chain
  contextInterface: varchar("context_interface", { length: 100 }), // e.g., "tokens.fun"
  contextPlatform: varchar("context_platform", { length: 50 }), // e.g., "web", "api", "telegram"
  contextId: text("context_id"), // external reference ID
  
  // Source tracking for API deployments
  source: varchar("source", { length: 100 }), // API source identifier
  sourceUserId: text("source_user_id"), // User ID from source platform
  
  // ============================================================================
  // Status & Verification
  // ============================================================================
  isVerified: boolean("is_verified").default(false),
  isActive: boolean("is_active").default(true),
  isAgentToken: boolean("is_agent_token").default(false),
  isFeatured: boolean("is_featured").default(false), // True if this is a user's agent token (vs app token)
  
  // ============================================================================
  // Creator Social Accounts (verified via Privy OAuth)
  // ============================================================================
  creatorFarcasterFid: integer("creator_farcaster_fid"),
  creatorFarcasterUsername: varchar("creator_farcaster_username", { length: 255 }),
  creatorTwitterHandle: varchar("creator_twitter_handle", { length: 255 }),
  creatorTwitterUserId: varchar("creator_twitter_user_id", { length: 255 }),
  
  // ============================================================================
  // External App & Dune Revenue Tracking
  // ============================================================================
  category: varchar("category", { length: 50 }), // e.g. 'Crypto X AI', 'DeFi', 'Gaming', 'Social'
  tokenSource: varchar("token_source", { length: 20 }).default("minidev"), // 'minidev' | 'external' | 'agent' (X-bot agent coin: chart-only, no app preview)
  appUrl: text("app_url"), // External app URL for preview iframe
  duneQueryIds: jsonb("dune_query_ids").$type<string[]>(),
  duneRevenueColumn: text("dune_revenue_column"), // column name in Dune query result that holds revenue (e.g. "revenue_usd")
  duneRevenueCached: text("dune_revenue_cached"), // stored as string for precision (USD)
  duneLastFetchedAt: timestamp("dune_last_fetched_at"),
  lifetimeFeesToken: text("lifetime_fees_token"),
  lifetimeFeesWeth: text("lifetime_fees_weth"),
  feesLastCollectedAt: timestamp("fees_last_collected_at"),
  dopplerCollectedFees0Raw: text("doppler_collected_fees0_raw").default("0"),
  dopplerCollectedFees1Raw: text("doppler_collected_fees1_raw").default("0"),
  dopplerCollectedRevenueUsd: text("doppler_collected_revenue_usd"),
  // Gross fees generated by this token, USD at earn time, from fee_events (lib/fees/pricePass.ts).
  feesGeneratedUsd: text("fees_generated_usd"),
  dopplerCollectCount: integer("doppler_collect_count").default(0),
  dopplerLastCollectedAt: timestamp("doppler_last_collected_at"),
  dopplerFeeLastFetchedAt: timestamp("doppler_fee_last_fetched_at"),

  // ============================================================================
  // Cached Market Data (refreshed by cron from DexScreener)
  // ============================================================================
  cachedPriceUsd: text("cached_price_usd"),
  cachedMarketCap: text("cached_market_cap"),
  cachedVolume24h: text("cached_volume_24h"),
  cachedPriceChange24h: text("cached_price_change_24h"),
  cachedLiquidityUsd: text("cached_liquidity_usd"),
  marketDataUpdatedAt: timestamp("market_data_updated_at"),

  // ============================================================================
  // Minidev Build Tracking
  // ============================================================================
  customSlug: text("custom_slug").unique(),
  minidevIdeaId: text("minidev_idea_id"),
  minidevPreviewUrl: text("minidev_preview_url"),
  minidevBuildStatus: varchar("minidev_build_status", { length: 20 }).default("pending"), // pending | building | preview_ready | completed | failed | live
  minidevSetupUrl: text("minidev_setup_url"),

  // ============================================================================
  // Referral Tracking
  // ============================================================================
  referralCode: varchar("referral_code", { length: 20 }),
  referrerWallet: varchar("referrer_wallet", { length: 42 }),

  // ============================================================================
  // Per-Token Buyback (Turnkey wallet, provisioned at creation via earnkit)
  // ============================================================================
  // Address of the dedicated Turnkey wallet for this token's buyback. Set as a
  // beneficiary in the Doppler deploy, so fee revenue lands here in WETH. The
  // earnkit shared-split worker monitors the wallet, swaps WETH -> this token,
  // and burns. Null for tokens deployed before this feature shipped.
  buybackWalletAddress: varchar("buyback_wallet_address", { length: 42 }),
  // Foreign reference to earnkit's SharedSplitBuybackConfig.id. Stored as
  // opaque text — earnkit is a separate database.
  buybackConfigId: text("buyback_config_id"),
  // Share of total LP fees routed to the buyback wallet (absolute %, not a
  // ratio of the creator's slice). Immutable after deployment because
  // Doppler beneficiaries are baked into StreamableFeesLockerV2 at deploy time.
  buybackPercent: integer("buyback_percent").default(10),

  // ============================================================================
  // Timestamps
  // ============================================================================
  deployedAt: timestamp("deployed_at"), // actual deployment time from block
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Token apps table - stores 0..N apps linked to a deployed token.
// Introduced by the multi-app feature. During the rollback window the legacy
// 1:1 app fields on `deployed_tokens` (appUrl, minidevIdeaId, minidevPreviewUrl,
// customSlug, minidevBuildStatus, minidevSetupUrl) are kept in sync; once this
// table is the authoritative source, a follow-up migration drops them.
export const tokenApps = pgTable(
  "token_apps",
  {
    id: text("id").primaryKey(), // uuid, generated server-side

    // Cascade from the token. If a deployed_tokens row is hard-deleted (rare;
    // Crystals prefers isActive soft-delete) every associated app row is dropped.
    tokenAddress: varchar("token_address", { length: 42 })
      .notNull()
      .references(() => deployedTokens.tokenAddress, { onDelete: "cascade" }),

    // Whichever user added this app. RESTRICT: do not allow a user delete to
    // silently drop app rows. The backfill uses deployedTokens.userId for
    // historical rows; future adds use the authenticated Privy wallet's userId.
    addedByUserId: text("added_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),

    // How this app was linked. "minidev" = generated via minidev-backend;
    // "external" = creator pasted a URL to an app they built elsewhere.
    source: varchar("source", { length: 20 }).notNull(),

    // Display fields (shown on coin page and apps dashboard)
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    imageUrl: text("image_url"),

    // Current displayable URL. Invariant: this is always the URL to show the
    // user RIGHT NOW. For external apps it's the creator-provided URL. For
    // minidev apps it's the preview URL during build, then the production URL
    // after go-live. Matches the semantic of deployed_tokens.appUrl today.
    url: text("url").notNull(),

    // Minidev-specific (null for external apps). minidevProjectId is unique
    // because the internal callback from minidev-backend keys updates by it;
    // non-unique would make the write ambiguous if two rows ever collided.
    minidevProjectId: text("minidev_project_id").unique(),
    minidevPreviewUrl: text("minidev_preview_url"),
    minidevBuildStatus: varchar("minidev_build_status", { length: 20 }),
    minidevSetupUrl: text("minidev_setup_url"),
    customSlug: text("custom_slug").unique(),

    // Per-app go-live state (v1 ships per-app go-live — each app has its own
    // production environment and API keys). isLive mirrors minidev-backend's
    // webProjects.isLive for this specific app.
    isLive: boolean("is_live").default(false).notNull(),

    // Ordering. Display order is (isPrimary DESC, sortOrder ASC, createdAt ASC).
    // Primary app = hero iframe on coin page; others render as image cards.
    // NOTE: name is `isPrimary` (NOT `isFeatured`) to avoid collision with
    // deployed_tokens.isFeatured which means "agent token vs app token."
    isPrimary: boolean("is_primary").default(false).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),

    // Agent/owner curation (TOK-37): display status for the Agent Activity
    // showcase. active (default) | featured (surfaced first) | deprecated
    // (own section, dimmed) | hidden (excluded from the public showcase).
    // Ordering within a status still uses sortOrder. Distinct from isPrimary,
    // which controls the hero iframe on the coin page.
    displayStatus: varchar("display_status", { length: 20 })
      .default("active")
      .notNull(),

    // Per-app Dune revenue tracking. Complements token-level tracking on
    // deployed_tokens; creators can attribute revenue per app.
    duneQueryIds: jsonb("dune_query_ids").$type<string[]>(),
    duneRevenueColumn: text("dune_revenue_column"),
    cachedRevenueUsd: text("cached_revenue_usd"),
    duneLastFetchedAt: timestamp("dune_last_fetched_at"),

    // True only for apps created via the new chat-style build-experience flow
    // (added 2026-05). Gates the Continue Building button on /app/[appId] and
    // the build page itself, so legacy form-only apps don't see UI for a flow
    // they were never given. Backfill leaves all existing rows false.
    buildExperienceEnabled: boolean("build_experience_enabled")
      .default(false)
      .notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    // Coin page read: list all apps for a token, primary first.
    tokenAddressSortIdx: index("token_apps_token_address_sort_idx").on(
      t.tokenAddress,
      t.sortOrder,
    ),
    // Enforce one primary app per token. Partial index so non-primary rows
    // never conflict. Must NOT be DEFERRABLE — the PATCH isPrimary flip is a
    // two-step transaction that relies on statement-boundary enforcement.
    onePrimaryPerTokenIdx: uniqueIndex("one_primary_per_token")
      .on(t.tokenAddress)
      .where(sql`is_primary = true`),
  }),
);

// Agents table - first-class AI agents launched on tokens.fun.
// Each agent owns exactly one coin (deployed_tokens) referenced by
// tokenAddress, and 0..N agent_apps it has built. Agent-specific config
// (x402 split, revenue wallet, buyback, skills) lives here so the token row
// stays purely on-chain data. New agents only — existing isAgentToken rows
// are not backfilled.
export const agents = pgTable(
  "agents",
  {
    id: text("id").primaryKey(), // uuid, generated server-side

    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // The agent's coin. One agent <-> one token. The on-chain token row stays
    // the source of truth for chain data; the agent just references it.
    tokenAddress: varchar("token_address", { length: 42 })
      .notNull()
      .unique()
      .references(() => deployedTokens.tokenAddress, { onDelete: "cascade" }),

    // ---- Identity (display) ----
    name: varchar("name", { length: 255 }).notNull(),
    symbol: varchar("symbol", { length: 20 }),
    imageUrl: text("image_url"),
    description: text("description"),

    // ---- Branding (agent-curated via TOK-37) ----
    // Short tagline + external links shown in the Agent Activity header. Avatar
    // reuses imageUrl above. Written by the owner or the agent's mk_ key.
    tagline: varchar("tagline", { length: 255 }),
    links: jsonb("links").$type<{ title: string; url: string }[]>(),

    // ---- Creator socials (verified via Privy OAuth) ----
    creatorFarcasterFid: integer("creator_farcaster_fid"),
    creatorFarcasterUsername: varchar("creator_farcaster_username", {
      length: 255,
    }),
    creatorTwitterHandle: varchar("creator_twitter_handle", { length: 255 }),
    creatorTwitterUserId: varchar("creator_twitter_user_id", { length: 255 }),

    // ---- x402 revenue routing ----
    // Connected wallet that receives the agent's cut of x402 revenue.
    revenueWalletAddress: varchar("revenue_wallet_address", { length: 42 }),
    // 0xSplits contract that routes x402 revenue (deployed by earnkit).
    splitAddress: varchar("split_address", { length: 42 }),

    // ---- Buyback (drawn from the user's cut; mirrors deployed_tokens) ----
    buybackEnabled: boolean("buyback_enabled").default(false).notNull(),
    buybackPercent: integer("buyback_percent").default(0).notNull(),
    buybackWalletAddress: varchar("buyback_wallet_address", { length: 42 }),
    buybackConfigId: text("buyback_config_id"),

    // ---- Capabilities ----
    skills: jsonb("skills").$type<string[]>(), // e.g. ["build-apps"]
    autonomousBuild: boolean("autonomous_build").default(false).notNull(),

    // ---- Status ----
    isActive: boolean("is_active").default(true).notNull(),
    isFeatured: boolean("is_featured").default(false).notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    userIdx: index("agents_user_id_idx").on(t.userId),
  }),
);

// Agent apps - 0..N apps an agent has built. Mirror of token_apps but keyed
// by agentId instead of tokenAddress.
export const agentApps = pgTable(
  "agent_apps",
  {
    id: text("id").primaryKey(),

    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),

    addedByUserId: text("added_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),

    source: varchar("source", { length: 20 }).notNull(), // 'minidev' | 'external'

    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    imageUrl: text("image_url"),
    url: text("url").notNull(),

    minidevProjectId: text("minidev_project_id").unique(),
    minidevPreviewUrl: text("minidev_preview_url"),
    minidevBuildStatus: varchar("minidev_build_status", { length: 20 }),
    minidevSetupUrl: text("minidev_setup_url"),
    customSlug: text("custom_slug").unique(),

    isLive: boolean("is_live").default(false).notNull(),
    isPrimary: boolean("is_primary").default(false).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),

    duneQueryIds: jsonb("dune_query_ids").$type<string[]>(),
    duneRevenueColumn: text("dune_revenue_column"),
    cachedRevenueUsd: text("cached_revenue_usd"),
    duneLastFetchedAt: timestamp("dune_last_fetched_at"),

    buildExperienceEnabled: boolean("build_experience_enabled")
      .default(false)
      .notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    agentSortIdx: index("agent_apps_agent_id_sort_idx").on(
      t.agentId,
      t.sortOrder,
    ),
    onePrimaryPerAgentIdx: uniqueIndex("one_primary_per_agent")
      .on(t.agentId)
      .where(sql`is_primary = true`),
  }),
);

// Token announcements table - social post links (Twitter/Farcaster) curated by token admin
export const tokenAnnouncements = pgTable(
  "token_announcements",
  {
    id: text("id").primaryKey(),
    tokenAddress: varchar("token_address", { length: 42 })
      .notNull()
      .references(() => deployedTokens.tokenAddress, { onDelete: "cascade" }),
    url: text("url").notNull(),
    platform: varchar("platform", { length: 20 }).notNull(), // 'twitter' | 'farcaster'
    addedByWallet: varchar("added_by_wallet", { length: 42 }).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    tokenAddressIdx: index("token_announcements_token_address_idx").on(
      t.tokenAddress,
      t.sortOrder,
      t.createdAt,
    ),
  }),
);

// Referral codes table - stores user referral codes for fee sharing
export const referralCodes = pgTable("referral_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 20 }).notNull().unique(),
  walletAddress: varchar("wallet_address", { length: 42 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  deployedTokens: many(deployedTokens),
  agents: many(agents),
  referralCode: one(referralCodes),
}));

export const deployedTokensRelations = relations(deployedTokens, ({ one, many }) => ({
  user: one(users, {
    fields: [deployedTokens.userId],
    references: [users.id],
  }),
  tokenApps: many(tokenApps),
  agent: one(agents),
}));

export const agentsRelations = relations(agents, ({ one, many }) => ({
  user: one(users, {
    fields: [agents.userId],
    references: [users.id],
  }),
  token: one(deployedTokens, {
    fields: [agents.tokenAddress],
    references: [deployedTokens.tokenAddress],
  }),
  apps: many(agentApps),
}));

export const agentAppsRelations = relations(agentApps, ({ one }) => ({
  agent: one(agents, {
    fields: [agentApps.agentId],
    references: [agents.id],
  }),
  addedBy: one(users, {
    fields: [agentApps.addedByUserId],
    references: [users.id],
  }),
}));

export const tokenAppsRelations = relations(tokenApps, ({ one }) => ({
  token: one(deployedTokens, {
    fields: [tokenApps.tokenAddress],
    references: [deployedTokens.tokenAddress],
  }),
  addedBy: one(users, {
    fields: [tokenApps.addedByUserId],
    references: [users.id],
  }),
}));

export const referralCodesRelations = relations(referralCodes, ({ one }) => ({
  user: one(users, {
    fields: [referralCodes.userId],
    references: [users.id],
  }),
}));

// Types
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type DeployedToken = typeof deployedTokens.$inferSelect;
export type NewDeployedToken = typeof deployedTokens.$inferInsert;
export type TokenApp = typeof tokenApps.$inferSelect;
export type NewTokenApp = typeof tokenApps.$inferInsert;
export type ReferralCode = typeof referralCodes.$inferSelect;
export type NewReferralCode = typeof referralCodes.$inferInsert;
export type TokenAnnouncement = typeof tokenAnnouncements.$inferSelect;
export type NewTokenAnnouncement = typeof tokenAnnouncements.$inferInsert;

// Agent metrics read-model (TOK-27). The tokens-agent runtime UPSERTs one row
// per agent each metering loop; Crystals' coin page / agent-activity panel READS
// this row (it never calls the daemon — runway is computed in-process there).
// Financial-truth fields are NULLABLE so they are never zero-faked before real
// on-chain / revenue tracking lands. Keyed by the agent's treasury wallet, which
// is stable and exists before the coin launches (so day-zero metrics have a home);
// `tokenAddress` fills in once the coin is launched and is what the coin page reads.
export const agentMetrics = pgTable("agent_metrics", {
  treasuryAddress: varchar("treasury_address", { length: 42 }).primaryKey(), // lowercased; stable per-agent key
  tokenAddress: varchar("token_address", { length: 42 }),                    // the agent's coin, once launched (nullable pre-launch)
  // Operational — sourced from agentState (available now):
  runwayDays: doublePrecision("runway_days"),                                // null = infinite / no ledger attached
  creditBurn7dAvg: doublePrecision("credit_burn_7d_avg"),
  creditBalance: doublePrecision("credit_balance"),
  // Financial truth — nullable until on-chain / revenue tracking lands (never zero-faked):
  treasuryUsd: doublePrecision("treasury_usd"),                              // treasury holdings valued in USD
  revenueUsd: doublePrecision("revenue_usd"),
  netProfitUsd: doublePrecision("net_profit_usd"),
  dividendsUsd: doublePrecision("dividends_usd"),
  holdingsJson: jsonb("holdings_json").$type<Array<{ asset: string; amount: string; usd: number | null }>>(),
  // Spend transparency — where the money went (breakdown by kind + a recent spend log), for the
  // dashboard's Operating Expenses card. null until any spend is recorded.
  expensesJson: jsonb("expenses_json").$type<{
    lifetimeUsd: number;
    trailing7dUsd: number;
    byKind: Record<string, number>;
    recent: { ts: number; kind: string; usd: number }[];
  }>(),
  // Liveness:
  status: varchar("status", { length: 32 }),                                 // 'building' | 'discovering' | 'idle' | ...
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  index("agent_metrics_token_idx").on(t.tokenAddress),
]);

export type AgentMetrics = typeof agentMetrics.$inferSelect;
export type NewAgentMetrics = typeof agentMetrics.$inferInsert;

// The agent's own grounded investor updates (design §4) — free-form NARRATIVE only. Numbers come from
// agent_metrics (never fabricated here); an update may reference a real on-chain tx via refTxHash. Rendered
// in the coin page's agent feed. Tiered by audience ('traders' = public curated; 'human' = full detail).
export const agentUpdates = pgTable("agent_updates", {
  id: text("id").primaryKey(), // uuid, generated server-side (matches the rest of this schema)
  tokenAddress: varchar("token_address", { length: 42 }).notNull(), // the agent's coin
  audience: varchar("audience", { length: 16 }).default("traders").notNull(), // 'traders' | 'human' | 'x'
  kind: varchar("kind", { length: 24 }).default("update").notNull(),          // 'update'|'dividend'|'ship'|'alert'
  body: text("body").notNull(),                                                // the narrative (prose only)
  refTxHash: varchar("ref_tx_hash", { length: 66 }),                           // grounding: a real settled tx, if any
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("agent_updates_token_idx").on(t.tokenAddress, t.createdAt),
]);

export type AgentUpdate = typeof agentUpdates.$inferSelect;
export type NewAgentUpdate = typeof agentUpdates.$inferInsert;

export const feeEvents = pgTable("fee_events", {
  chainId: integer("chain_id").notNull(),
  txHash: varchar("tx_hash", { length: 66 }).notNull(),
  logIndex: integer("log_index").notNull(),
  leg: smallint("leg").notNull().default(0),
  blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
  blockTime: timestamp("block_time", { withTimezone: true }).notNull(),
  tokenAddress: varchar("token_address", { length: 42 }),
  protocol: varchar("protocol", { length: 10 }).notNull(),
  source: varchar("source", { length: 24 }).notNull(),
  role: varchar("role", { length: 16 }).notNull(),
  slotIndex: smallint("slot_index"),
  recipient: varchar("recipient", { length: 42 }).notNull(),
  feeToken: varchar("fee_token", { length: 42 }).notNull(),
  amountRaw: numeric("amount_raw").notNull(),
  decimals: smallint("decimals").notNull(),
  priceUsd: numeric("price_usd"),
  usdAtEarn: numeric("usd_at_earn"),
  pricedAt: timestamp("priced_at", { withTimezone: true }),
  insertedAt: timestamp("inserted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.chainId, t.txHash, t.logIndex, t.leg] }) }));
