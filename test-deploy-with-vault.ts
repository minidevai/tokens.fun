/**
 * Test script to deploy a token with vault configuration via the API
 * 
 * Usage:
 * 1. Set environment variables: DEPLOY_API_KEY, BASE_URL (optional)
 * 2. Run: npx ts-node test-deploy-with-vault.ts
 */

const BASE_URL = "http://localhost:3002";
const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY;

if (!DEPLOY_API_KEY) {
  console.error("Error: DEPLOY_API_KEY environment variable is required");
  console.log("Usage: DEPLOY_API_KEY=your_key npx ts-node test-deploy-with-vault.ts");
  process.exit(1);
}

const API_KEY            = 'hA0yRDYWMbYl9ZTFVkGMD5wbp';
const API_SECRET         = 'sU0OiEQaMJ1N5GmtbKu32mzL3gaIPdoJ0TrlIZvEc5owfqDo2X';
const ACCESS_TOKEN       = '1882483839148404737-JvzykCOWnwH3G0kZG1RMcJKA0s14wy';
const ACCESS_TOKEN_SECRET = 'imlq5ETR9REJY7Y7dsSrEMOgVBBl1184cn2DEZ0kj2MKg';

// Test wallet address - replace with your actual wallet
const TEST_WALLET = process.env.TEST_WALLET || "0x742d35Cc6634C0532925a3b844Bc454e4438f44e";

interface DeployRequest {
  name: string;
  symbol: string;
  creatorWallet: string;
  description?: string;
  imageUrl?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  devBuyEth?: number;
  vault?: {
    percentage: number;
    lockupDays: number;
    vestingDays?: number;
  };
  feeType?: "static" | "dynamic";
  source?: string;
  sourceUserId?: string;
}

async function deployToken(config: DeployRequest) {
  console.log("\n=== Deploying Token ===");
  console.log("Config:", JSON.stringify(config, null, 2));
  
  const response = await fetch(`${BASE_URL}/api/v1/deploy`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${DEPLOY_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(config),
  });

  const data = await response.json();
  
  if (!response.ok) {
    console.error("\n❌ Deployment failed:");
    console.error("Status:", response.status);
    console.error("Response:", JSON.stringify(data, null, 2));
    return null;
  }

  console.log("\n✅ Deployment successful!");
  console.log("Token Address:", data.tokenAddress);
  console.log("Transaction Hash:", data.txHash);
  console.log("URLs:", data.urls);
  
  return data;
}

async function checkVaultInfo(tokenAddress: string) {
  console.log("\n=== Checking Vault Info ===");
  
  const response = await fetch(`${BASE_URL}/api/vault-info?tokenAddress=${tokenAddress}`);
  
  if (!response.ok) {
    console.log("Vault info endpoint not available or token has no vault");
    return null;
  }
  
  const data = await response.json();
  console.log("Vault Info:", JSON.stringify(data, null, 2));
  return data;
}

async function main() {
  console.log("=== Token Deployment Test with Vault ===");
  console.log("Base URL:", BASE_URL);
  console.log("Test Wallet:", TEST_WALLET);
  
  // Generate unique token name/symbol for testing
  const timestamp = Date.now().toString().slice(-6);
  
  // Test 1: Deploy token WITH vault configuration
  const tokenWithVault: DeployRequest = {
    name: `Test Vault Token ${timestamp}`,
    symbol: `TVT${timestamp.slice(-3)}`,
    creatorWallet: TEST_WALLET,
    description: "A test token with vault configuration for locked token allocation",
    vault: {
      percentage: 10,      // 10% of tokens locked in vault
      lockupDays: 7,       // 7 days lockup (minimum)
      vestingDays: 30,     // 30 days linear vesting after lockup
    },
    feeType: "dynamic",
    devBuyEth: 0.001,      // Small dev buy for testing
    source: "test-script",
    sourceUserId: "test-user-1",
  };

  console.log("\n--- Test 1: Token with Vault ---");
  const result1 = await deployToken(tokenWithVault);
  
  if (result1?.tokenAddress) {
    // Wait a bit for blockchain state to update
    console.log("\nWaiting 5 seconds for blockchain confirmation...");
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    // Check vault info
    await checkVaultInfo(result1.tokenAddress);
  }

  // Test 2: Deploy token WITHOUT vault (for comparison)
  const tokenWithoutVault: DeployRequest = {
    name: `Test No Vault ${timestamp}`,
    symbol: `TNV${timestamp.slice(-3)}`,
    creatorWallet: TEST_WALLET,
    description: "A test token without vault configuration",
    feeType: "static",
    source: "test-script",
    sourceUserId: "test-user-1",
  };

  console.log("\n--- Test 2: Token without Vault ---");
  const result2 = await deployToken(tokenWithoutVault);

  // Summary
  console.log("\n=== Test Summary ===");
  console.log("Token with Vault:", result1?.tokenAddress || "Failed");
  console.log("Token without Vault:", result2?.tokenAddress || "Failed");
  
  if (result1?.tokenAddress) {
    console.log("\n📋 Next Steps:");
    console.log(`1. View token on BaseScan: ${result1.urls?.basescan}`);
    console.log(`2. View token on tokens.fun: ${result1.urls?.tokensfun}`);
    console.log(`3. Check vault status at: ${BASE_URL}/api/vault-info?tokenAddress=${result1.tokenAddress}`);
    console.log(`4. Vault contract: 0xAc94FBBd8FE7Ca4ce453d8B589aC4f2A367c6105`);
  }
}

main().catch(console.error);
