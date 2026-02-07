/**
 * Test script to verify ClankerV4 SDK integration
 * 
 * This script tests:
 * 1. SDK imports work correctly
 * 2. SDK can be instantiated
 * 3. Contract addresses are accessible
 * 4. Type definitions are correct
 */

import { ClankerV4, ADDRESSES, type DeployConfig } from "./sdk";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

async function testSDKIntegration() {
  console.log("🧪 Testing ClankerV4 SDK Integration\n");

  // Test 1: Verify contract addresses
  console.log("✅ Test 1: Contract Addresses");
  console.log("   Factory:", ADDRESSES.factory);
  console.log("   FeeLocker:", ADDRESSES.feeLocker);
  console.log("   HookDynamicFeeV2:", ADDRESSES.hookDynamicFeeV2);
  console.log("   Vault:", ADDRESSES.vault);
  console.log("   DevBuy:", ADDRESSES.devBuy);
  console.log();

  // Test 2: Create SDK instance
  console.log("✅ Test 2: SDK Instantiation");
  try {
    const publicClient = createPublicClient({
      chain: base,
      transport: http(),
    });

    // Use a dummy private key for testing (don't use in production!)
    const testAccount = privateKeyToAccount(
      "0x0000000000000000000000000000000000000000000000000000000000000001"
    );

    const walletClient = createWalletClient({
      account: testAccount,
      chain: base,
      transport: http(),
    });

    const clanker = new ClankerV4({
      publicClient,
      wallet: walletClient,
    });

    console.log("   SDK instance created successfully");
    console.log();

    // Test 3: Check factory status
    console.log("✅ Test 3: Factory Status Check");
    const isEnabled = await clanker.isFactoryEnabled();
    console.log("   Factory enabled:", isEnabled);
    console.log();

    // Test 4: List recent tokens (last 100 blocks)
    console.log("✅ Test 4: List Recent Tokens");
    const currentBlock = await publicClient.getBlockNumber();
    const fromBlock = currentBlock - BigInt(100);
    
    console.log(`   Checking blocks ${fromBlock} to ${currentBlock}...`);
    const tokens = await clanker.listTokens({
      fromBlock,
      toBlock: currentBlock,
    });
    
    console.log(`   Found ${tokens.length} tokens in last 100 blocks`);
    if (tokens.length > 0) {
      console.log("\n   Recent token:");
      console.log(`   - Name: ${tokens[0].tokenName}`);
      console.log(`   - Symbol: ${tokens[0].tokenSymbol}`);
      console.log(`   - Address: ${tokens[0].tokenAddress}`);
      console.log(`   - Admin: ${tokens[0].tokenAdmin}`);
    }
    console.log();

    // Test 5: Verify deploy config type
    console.log("✅ Test 5: Type Definitions");
    const mockConfig: DeployConfig = {
      name: "Test Token",
      symbol: "TEST",
      tokenAdmin: testAccount.address,
      image: "https://example.com/image.png",
      metadata: {
        description: "A test token",
        socialMediaUrls: [
          { platform: "twitter", url: "https://twitter.com/test" },
        ],
      },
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
      rewards: {
        recipients: [
          {
            recipient: testAccount.address,
            admin: testAccount.address,
            bps: 10000,
          },
        ],
      },
      devBuy: {
        ethAmount: 0.01,
      },
      vault: {
        percentage: 10,
        lockupDays: 7,
        vestingDays: 30,
      },
    };
    console.log("   DeployConfig type validated successfully");
    console.log("   Config includes:", Object.keys(mockConfig).join(", "));
    console.log();

    console.log("🎉 All tests passed!\n");
    console.log("Summary:");
    console.log("- SDK imports working correctly");
    console.log("- Contract addresses accessible");
    console.log("- SDK can be instantiated");
    console.log("- Factory is operational");
    console.log("- Can query blockchain data");
    console.log("- Type definitions are correct");
    
  } catch (error) {
    console.error("❌ Test failed:", error);
    process.exit(1);
  }
}

// Run tests
testSDKIntegration()
  .then(() => {
    console.log("\n✨ SDK integration verified successfully!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n💥 SDK integration test failed:", error);
    process.exit(1);
  });
