/**
 * Example: List all deployed tokens and get token details
 * 
 * Run with: npx ts-node scripts/sdk/examples/list-tokens.ts
 */

import { createPublicClient, http, type Hex, type Address } from "viem";
import { base } from "viem/chains";
import { ClankerV4, formatTokenAmount } from "../index";
import * as dotenv from "dotenv";

dotenv.config();

const RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";

async function main() {
  // Create public client (no wallet needed for read operations)
  const publicClient = createPublicClient({
    chain: base,
    transport: http(RPC_URL),
  });

  // Initialize SDK with a dummy wallet (not needed for reads)
  const clanker = new ClankerV4({
    publicClient,
    wallet: null as any, // Not needed for read operations
  });

  console.log("=".repeat(60));
  console.log("CLANKER V4 SDK - LIST TOKENS EXAMPLE");
  console.log("=".repeat(60));
  console.log("");

  // ============================================================================
  // List all tokens
  // ============================================================================
  console.log("Fetching all deployed tokens...");
  
  const tokens = await clanker.listTokens();
  
  console.log(`\nFound ${tokens.length} tokens:\n`);
  console.log("-".repeat(60));

  for (const token of tokens) {
    console.log(`Token: ${token.tokenName} (${token.tokenSymbol})`);
    console.log(`  Address: ${token.tokenAddress}`);
    console.log(`  Admin: ${token.tokenAdmin}`);
    console.log(`  Paired With: ${token.pairedToken}`);
    console.log(`  Hook: ${token.hook}`);
    console.log(`  Locker: ${token.locker}`);
    console.log(`  MEV Module: ${token.mevModule}`);
    console.log(`  Block: ${token.blockNumber}`);
    console.log(`  Tx: ${token.txHash}`);
    if (token.extensions.length > 0) {
      console.log(`  Extensions: ${token.extensions.join(", ")}`);
    }
    console.log("");
  }

  // ============================================================================
  // Get details for a specific token (if any exist)
  // ============================================================================
  if (tokens.length > 0) {
    const firstToken = tokens[0];
    console.log("-".repeat(60));
    console.log(`\nDetailed info for ${firstToken.tokenSymbol}:`);
    console.log("-".repeat(60));

    try {
      const details = await clanker.getTokenDetails(firstToken.tokenAddress);
      
      console.log(`Name: ${details.name}`);
      console.log(`Symbol: ${details.symbol}`);
      console.log(`Address: ${details.address}`);
      console.log(`Decimals: ${details.decimals}`);
      console.log(`Total Supply: ${formatTokenAmount(details.totalSupply)} tokens`);
      console.log(`Admin: ${details.admin}`);
      console.log(`Original Admin: ${details.originalAdmin}`);
      console.log(`Verified: ${details.isVerified}`);
      console.log(`Image: ${details.image || "(none)"}`);
      console.log(`Context: ${details.context || "(none)"}`);
      
      if (details.metadata) {
        try {
          const metadata = JSON.parse(details.metadata);
          console.log(`Metadata:`, JSON.stringify(metadata, null, 2));
        } catch {
          console.log(`Metadata: ${details.metadata}`);
        }
      }
      
      if (details.deploymentInfo) {
        console.log(`\nDeployment Info:`);
        console.log(`  Hook: ${details.deploymentInfo.hook}`);
        console.log(`  Locker: ${details.deploymentInfo.locker}`);
        console.log(`  Extensions: ${details.deploymentInfo.extensions.join(", ") || "(none)"}`);
      }
    } catch (error) {
      console.log(`Could not fetch details: ${error}`);
    }
  }

  // ============================================================================
  // Output as JSON
  // ============================================================================
  console.log("\n" + "=".repeat(60));
  console.log("JSON Output:");
  console.log(JSON.stringify(tokens, (_, v) => typeof v === "bigint" ? v.toString() : v, 2));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
