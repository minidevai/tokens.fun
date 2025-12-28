import { pgTable, text, timestamp, varchar, jsonb } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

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
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  lastLoginAt: timestamp("last_login_at"),
});

// Deployed tokens table
export const deployedTokens = pgTable("deployed_tokens", {
  id: text("id").primaryKey(),
  
  // Foreign key to users table
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  
  // Token basic info
  tokenAddress: varchar("token_address", { length: 42 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  symbol: varchar("symbol", { length: 20 }).notNull(),
  
  // Deployment info
  txHash: varchar("tx_hash", { length: 66 }).notNull(),
  deployerAddress: varchar("deployer_address", { length: 42 }).notNull(),
  userWalletAddress: varchar("user_wallet_address", { length: 42 }).notNull(),
  
  // Optional metadata
  imageUrl: text("image_url"),
  description: text("description"),
  socialMediaUrls: jsonb("social_media_urls").$type<string[]>(),
  
  // Tokenomics
  devBuyEthAmount: text("dev_buy_eth_amount"), // ETH amount used for dev buy
  vaultPercentage: text("vault_percentage"), // Percentage of tokens vaulted
  vaultLockupDays: text("vault_lockup_days"), // Number of days tokens are locked
  
  // Context
  contextPlatform: varchar("context_platform", { length: 50 }),
  contextMessageId: text("context_message_id"),
  contextUserId: text("context_user_id"),
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  deployedTokens: many(deployedTokens),
}));

export const deployedTokensRelations = relations(deployedTokens, ({ one }) => ({
  user: one(users, {
    fields: [deployedTokens.userId],
    references: [users.id],
  }),
}));

// Types
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type DeployedToken = typeof deployedTokens.$inferSelect;
export type NewDeployedToken = typeof deployedTokens.$inferInsert;
