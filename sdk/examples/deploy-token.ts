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
    
    // Dynamic fee configuration - Clanker recommended
    // See: https://clanker.gitbook.io/clanker-documentation/references/core-contracts/v4/clankerhook/clankerhookdynamicfee
    fees: {
      type: "dynamic" as const,
      baseFee: 10000,                   // 1% minimum (like MINI token)
      maxFee: 30000,                    // 3% maximum (like MINI token)
      referenceTickFilterPeriod: 30,   // 30 seconds (Clanker recommended)
      resetPeriod: 120,                // 2 minutes (Clanker recommended)
      resetTickFilter: 200,            // 2% price movement
      feeControlNumerator: 500000000,  // 500M (Clanker recommended)
      decayFilterBps: 7500,            // 75% decay (Clanker recommended)
    },
    
    // Pool configuration with Clanker's official "Project" liquidity staircase
    // From: https://github.com/clanker-devco/clanker-sdk/blob/main/src/constants.ts
    pool: {
      tickIfToken0IsClanker: -230_400, // Clanker SDK default: ~$27K market cap
      positions: [
        { tickLower: -230_400, tickUpper: -214_000, positionBps: 1000 }, // 10% initial (~$27K-$130K)
        { tickLower: -214_000, tickUpper: -155_000, positionBps: 5000 }, // 50% early pump (~$130K-$50M)
        { tickLower: -202_000, tickUpper: -155_000, positionBps: 1500 }, // 15% mid pump (~$450K-$50M)
        { tickLower: -155_000, tickUpper: -120_000, positionBps: 2000 }, // 20% appreciation (~$50M-$1.5B)
        { tickLower: -141_000, tickUpper: -120_000, positionBps: 500 },  // 5% moon (~$200M-$1.5B)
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
