/**
 * Example: Deploy a token using the ClankerV4 SDK
 * 
 * This example shows how to migrate from the old clanker-sdk to the new ClankerV4 SDK.
 * The interface is designed to be as similar as possible for easy migration.
 * 
 * Run with: npx ts-node scripts/sdk/examples/deploy-token.ts
 */

import { createWalletClient, createPublicClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { ClankerV4, buildSocialMediaUrls } from "../index";
import * as dotenv from "dotenv";

dotenv.config();

// Configuration
const PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY as Hex;
const RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";

async function main() {
  if (!PRIVATE_KEY) {
    throw new Error("DEPLOYER_PRIVATE_KEY not set");
  }

  // Create account and clients
  const account = privateKeyToAccount(PRIVATE_KEY);
  
  const publicClient = createPublicClient({
    chain: base,
    transport: http(RPC_URL),
  });

  const walletClient = createWalletClient({
    account,
    chain: base,
    transport: http(RPC_URL),
  });

  // Initialize SDK
  const clanker = new ClankerV4({
    publicClient,
    wallet: walletClient,
  });

  console.log("=".repeat(60));
  console.log("CLANKER V4 SDK - DEPLOY TOKEN EXAMPLE");
  console.log("=".repeat(60));
  console.log(`Deployer: ${account.address}`);
  console.log("");

  // Check if factory is enabled
  const isEnabled = await clanker.isFactoryEnabled();
  if (!isEnabled) {
    console.error("Factory is disabled. Cannot deploy tokens.");
    return;
  }
  console.log("Factory is enabled ✓");

  // ============================================================================
  // Example 1: Simple token deployment (minimal config)
  // ============================================================================
  console.log("\n--- Example 1: Simple Deployment ---");
  
  const simpleConfig = {
    name: "My Simple Token",
    symbol: "MST",
    tokenAdmin: account.address,
    image: "https://example.com/image.png",
  };

  console.log("Config:", JSON.stringify(simpleConfig, null, 2));
  console.log("\nTo deploy, uncomment the deploy call below.");

  // Uncomment to actually deploy:
  // const { txHash, waitForTransaction, error } = await clanker.deploy(simpleConfig);
  // if (error) {
  //   console.error("Deployment error:", error);
  //   return;
  // }
  // console.log("Transaction submitted:", txHash);
  // const { address } = await waitForTransaction();
  // console.log("Token deployed at:", address);

  // ============================================================================
  // Example 2: Full-featured deployment (matching old SDK interface)
  // ============================================================================
  console.log("\n--- Example 2: Full-Featured Deployment ---");

  const fullConfig = {
    name: "My Full Token",
    symbol: "MFT",
    tokenAdmin: account.address,
    
    // Image URL
    image: "https://example.com/token-image.png",
    
    // Metadata with description and social links
    metadata: {
      description: "A fully-featured token deployment example",
      socialMediaUrls: buildSocialMediaUrls({
        website: "https://mytoken.com",
        twitter: "https://twitter.com/mytoken",
        telegram: "https://t.me/mytoken",
        farcaster: "https://warpcast.com/mytoken",
      }),
    },
    
    // Dynamic fee configuration (default)
    fees: {
      type: "dynamic" as const,
      clankerFee: 100,     // 1%
      pairedFee: 100,      // 1%
      baseFee: 50,         // 0.5% minimum
      maxFee: 500,         // 5% maximum
      referenceTickFilterPeriod: 3600,
      resetPeriod: 86400,
      resetTickFilter: 100,
      feeControlNumerator: 1000,
      decayFilterBps: 50,
    },
    
    // Pool configuration with custom positions
    pool: {
      tickIfToken0IsClanker: -423_800,
      positions: [
        { tickLower: -423_800, tickUpper: -318_400, positionBps: 9500 }, // 95%
        { tickLower: -318_400, tickUpper: -100_000, positionBps: 500 },  // 5%
      ],
    },
    
    // Reward split (40% creator, 60% platform)
    rewards: {
      recipients: [
        {
          recipient: account.address,
          admin: account.address,
          bps: 4_000, // 40%
        },
        {
          recipient: "0xc8A889577446153e28D42254B75238Ae31EC7D57" as Hex, // Platform wallet
          admin: "0xc8A889577446153e28D42254B75238Ae31EC7D57" as Hex,
          bps: 6_000, // 60%
        },
      ],
    },
    
    // Vault: 10% locked for 30 days, then vesting over 60 days
    vault: {
      percentage: 10,
      lockupDays: 30,
      vestingDays: 60,
    },
    
    // Dev buy: 0.01 ETH initial purchase
    devBuy: {
      ethAmount: 0.01,
      recipient: account.address,
    },
    
    // MEV protection
    mevProtection: "timeDelay" as const,
    
    // Context for tracking
    context: {
      interface: "ClankerV4-Example",
      platform: "documentation",
      id: "example-001",
    },
  };

  console.log("Config:", JSON.stringify(fullConfig, null, 2));

  // ============================================================================
  // Example 3: Migrate from old SDK syntax
  // ============================================================================
  console.log("\n--- Example 3: Old SDK Migration ---");
  console.log("Old SDK syntax maps directly to new SDK:");
  console.log(`
  // Old SDK:
  const clanker = new Clanker({ publicClient, wallet });
  await clanker.deploy({
    name: "Token",
    symbol: "TKN",
    tokenAdmin: address,
    fees: { type: "dynamic", ... },
    pool: { ... },
    rewards: { recipients: [...] },
    devBuy: { ethAmount: 0.01 },
    vault: { percentage: 10, lockupDays: 7 },
  });

  // New SDK (identical!):
  const clanker = new ClankerV4({ publicClient, wallet });
  await clanker.deploy({
    name: "Token",
    symbol: "TKN",
    tokenAdmin: address,
    fees: { type: "dynamic", ... },
    pool: { ... },
    rewards: { recipients: [...] },
    devBuy: { ethAmount: 0.01 },
    vault: { percentage: 10, lockupDays: 7 },
  });
  `);

  console.log("\n" + "=".repeat(60));
  console.log("Examples complete!");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
