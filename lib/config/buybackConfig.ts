// Buyback and Burn Configuration
// All parameters are configurable via environment variables

export const BUYBACK_CONFIG = {
  // Schedule: Default Daily 9 AM EST (14:00 UTC)
  // Cron format: minute hour day-of-month month day-of-week
  cronSchedule: process.env.BUYBACK_CRON_SCHEDULE || "0 14 * * *",

  // Minimum USD value to trigger buyback (default $100)
  minValueUsd: Number(process.env.BUYBACK_MIN_VALUE_USD) || 100,

  // Slippage tolerance in basis points (default 500 = 5%)
  slippageBps: Number(process.env.BUYBACK_SLIPPAGE_BPS) || 500,

  // Accumulates LP fees from every token's MINI-buyback share. Must match the
  // on-chain beneficiary set at deploy (NEXT_PUBLIC_BUYBACK_WALLET).
  buybackWallet: process.env.BUYBACK_WALLET_ADDRESS,

  // Private key for executing swaps (server-side only)
  buybackPrivateKey: process.env.BUYBACK_WALLET_PRIVATE_KEY,

  // Shared MINI-buyback share of each token's LP fees (default 10%).
  miniBuybackPercent: Number(process.env.MINI_BUYBACK_PERCENT) || 10,

  // MINI token address on Base
  miniToken:
    process.env.MINI_TOKEN_ADDRESS ||
    "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",

  // Burn address (tokens sent here are permanently removed from circulation)
  burnAddress:
    process.env.BURN_ADDRESS || "0x000000000000000000000000000000000000dEaD",

  // WETH address on Base
  weth: "0x4200000000000000000000000000000000000006",

  // Cron job authentication secret
  cronSecret: process.env.CRON_SECRET,

  // Base chain ID
  chainId: 8453,

  // RPC URL for Base
  rpcUrl: process.env.BASE_RPC_URL
    || (process.env.ALCHEMY_API_KEY ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}` : "")
    || "https://base.publicnode.com",
} as const;

// Validate required configuration
export function validateBuybackConfig(): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!BUYBACK_CONFIG.buybackWallet) {
    errors.push("BUYBACK_WALLET_ADDRESS is not configured");
  }

  if (!BUYBACK_CONFIG.buybackPrivateKey) {
    errors.push("BUYBACK_WALLET_PRIVATE_KEY is not configured");
  }

  if (!BUYBACK_CONFIG.cronSecret) {
    errors.push("CRON_SECRET is not configured");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export type BuybackConfig = typeof BUYBACK_CONFIG;
