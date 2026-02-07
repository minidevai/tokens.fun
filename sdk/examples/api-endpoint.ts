/**
 * Example: API Endpoint using ClankerV4 SDK
 * 
 * This example shows how to create an API endpoint that mirrors your old
 * Tokens Token Deployment API. Can be used with Next.js, Express, etc.
 * 
 * This is a reference implementation - adapt to your framework.
 */

import { createWalletClient, createPublicClient, http, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { ClankerV4, buildSocialMediaUrls, type DeployConfig } from "../index";

// ============================================================================
// Types (matching your old API)
// ============================================================================

interface PublicDeployRequest {
  // Required
  name: string;
  symbol: string;
  creatorWallet: string;
  
  // Optional metadata
  description?: string;
  imageUrl?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  
  // Optional dev buy
  devBuyEth?: number;
  
  // Optional vault configuration
  vault?: {
    percentage: number;
    lockupDays: number;
    vestingDays?: number;
  };
  
  // Optional fee type (defaults to "dynamic")
  feeType?: "static" | "dynamic";
  
  // Optional source tracking
  source?: string;
  sourceUserId?: string;
}

interface DeployResponse {
  success: boolean;
  tokenAddress?: string;
  txHash?: string;
  urls?: {
    clankerWorld: string;
    basescan: string;
    tokensfun?: string;
  };
  error?: string;
  message?: string;
}

// ============================================================================
// Configuration
// ============================================================================

// These would come from environment variables
const ADMIN_WALLET = process.env.ADMIN_WALLET_ADDRESS as Hex;
const GAS_WALLET_PRIVATE_KEY = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY as Hex;
const RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";

// ============================================================================
// API Handler
// ============================================================================

/**
 * Deploy a token via API.
 * This function mirrors your old /api/v1/deploy endpoint.
 */
export async function deployTokenApi(body: PublicDeployRequest): Promise<DeployResponse> {
  // Validate required fields
  if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
    return { success: false, error: "Invalid request", message: "Token name is required" };
  }

  if (!body.symbol || typeof body.symbol !== "string" || body.symbol.trim().length === 0) {
    return { success: false, error: "Invalid request", message: "Token symbol is required" };
  }

  if (!body.creatorWallet || typeof body.creatorWallet !== "string") {
    return { success: false, error: "Invalid request", message: "Creator wallet address is required" };
  }

  // Validate wallet address format
  if (!body.creatorWallet.startsWith("0x") || body.creatorWallet.length !== 42) {
    return { success: false, error: "Invalid request", message: "Creator wallet must be a valid Ethereum address (0x...)" };
  }

  // Validate symbol length
  if (body.symbol.length > 10) {
    return { success: false, error: "Invalid request", message: "Token symbol must be 10 characters or less" };
  }

  // Validate name length
  if (body.name.length > 50) {
    return { success: false, error: "Invalid request", message: "Token name must be 50 characters or less" };
  }

  // Validate dev buy amount if provided
  if (body.devBuyEth !== undefined) {
    if (typeof body.devBuyEth !== "number" || body.devBuyEth < 0 || body.devBuyEth > 10) {
      return { success: false, error: "Invalid request", message: "Dev buy amount must be between 0 and 10 ETH" };
    }
  }

  try {
    // Create account from gas wallet private key
    const account = privateKeyToAccount(GAS_WALLET_PRIVATE_KEY);

    // Create clients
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

    // Build social media URLs
    const socialMediaUrls = buildSocialMediaUrls({
      website: body.website,
      twitter: body.twitter,
      telegram: body.telegram,
      farcaster: body.farcaster,
    });

    // Build deployment config
    const deployConfig: DeployConfig = {
      name: body.name.trim(),
      symbol: body.symbol.trim().toUpperCase(),
      tokenAdmin: body.creatorWallet as Address,
      
      // Image
      image: body.imageUrl,
      
      // Metadata
      metadata: (body.description || socialMediaUrls.length > 0) ? {
        description: body.description,
        socialMediaUrls: socialMediaUrls.length > 0 ? socialMediaUrls : undefined,
      } : undefined,
      
      // Fee configuration
      fees: body.feeType === "static" 
        ? { type: "static" as const, clankerFee: 100, pairedFee: 100 }
        : {
            type: "dynamic" as const,
            baseFee: 10000,                   // 1% minimum (like MINI token)
            maxFee: 30000,                    // 3% maximum (like MINI token)
            referenceTickFilterPeriod: 30,   // 30 seconds (Clanker recommended)
            resetPeriod: 120,                // 2 minutes (Clanker recommended)
            resetTickFilter: 200,            // 2% price movement
            feeControlNumerator: 500000000,  // 500M (Clanker recommended)
            decayFilterBps: 7500,            // 75% decay (Clanker recommended)
          },
      
      // Rewards split: 40% to creator, 60% to platform
      rewards: {
        recipients: [
          {
            recipient: body.creatorWallet as Address,
            admin: body.creatorWallet as Address,
            bps: 4_000, // 40%
          },
          {
            recipient: ADMIN_WALLET || account.address,
            admin: ADMIN_WALLET || account.address,
            bps: 6_000, // 60%
          },
        ],
      },
      
      // Vault configuration
      vault: body.vault && body.vault.percentage > 0 ? {
        percentage: Math.min(Math.max(body.vault.percentage, 1), 90),
        lockupDays: Math.max(body.vault.lockupDays || 7, 7),
        vestingDays: body.vault.vestingDays || 0,
      } : undefined,
      
      // Dev buy
      devBuy: body.devBuyEth && body.devBuyEth > 0 ? {
        ethAmount: body.devBuyEth,
        recipient: body.creatorWallet as Address,
      } : undefined,
      
      // Context for tracking
      context: {
        interface: "Tokens-API-V4",
        platform: body.source || "external",
        id: body.sourceUserId,
      },
    };

    console.log(`[API] Deploying token: ${deployConfig.name} (${deployConfig.symbol}) for ${body.creatorWallet}`);

    // Deploy the token
    const { txHash, waitForTransaction, error } = await clanker.deploy(deployConfig);

    if (error) {
      console.error("[API] Deployment error:", error);
      return { success: false, error: "Deployment failed", message: error };
    }

    console.log("[API] Transaction submitted:", txHash);

    // Wait for transaction confirmation
    const { address } = await waitForTransaction();

    console.log("[API] Token deployed at:", address);

    return {
      success: true,
      tokenAddress: address,
      txHash,
      urls: {
        clankerWorld: `https://clanker.world/clanker/${address}`,
        basescan: `https://basescan.org/address/${address}`,
        tokensfun: `https://tokens.fun/coin/${address}`,
      },
    };
  } catch (error) {
    console.error("[API] Token deployment error:", error);
    return {
      success: false,
      error: "Internal server error",
      message: error instanceof Error ? error.message : "Unknown error occurred",
    };
  }
}

// ============================================================================
// Example: Next.js API Route
// ============================================================================

/**
 * Example Next.js API route handler.
 * Create a file at: app/api/v1/deploy/route.ts
 * 
 * ```typescript
 * import { NextRequest, NextResponse } from "next/server";
 * import { deployTokenApi } from "@/scripts/sdk/examples/api-endpoint";
 * 
 * export async function POST(request: NextRequest) {
 *   // Add your authentication here
 *   const authHeader = request.headers.get("authorization");
 *   if (!authHeader || authHeader !== `Bearer ${process.env.DEPLOY_API_KEY}`) {
 *     return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
 *   }
 * 
 *   const body = await request.json();
 *   const result = await deployTokenApi(body);
 * 
 *   if (!result.success) {
 *     return NextResponse.json(result, { status: 400 });
 *   }
 * 
 *   return NextResponse.json(result);
 * }
 * ```
 */

// ============================================================================
// Example: Express Route
// ============================================================================

/**
 * Example Express route handler.
 * 
 * ```typescript
 * import express from "express";
 * import { deployTokenApi } from "./api-endpoint";
 * 
 * const router = express.Router();
 * 
 * router.post("/deploy", async (req, res) => {
 *   // Add your authentication here
 *   const apiKey = req.headers.authorization?.replace("Bearer ", "");
 *   if (apiKey !== process.env.DEPLOY_API_KEY) {
 *     return res.status(401).json({ error: "Unauthorized" });
 *   }
 * 
 *   const result = await deployTokenApi(req.body);
 * 
 *   if (!result.success) {
 *     return res.status(400).json(result);
 *   }
 * 
 *   return res.json(result);
 * });
 * 
 * export default router;
 * ```
 */

// ============================================================================
// Test/Demo
// ============================================================================

async function demo() {
  console.log("=".repeat(60));
  console.log("API ENDPOINT EXAMPLE");
  console.log("=".repeat(60));
  console.log("");
  console.log("This file provides a deployTokenApi() function that mirrors");
  console.log("your old Tokens Token Deployment API (/api/v1/deploy).");
  console.log("");
  console.log("To use it:");
  console.log("1. Import the function in your API route");
  console.log("2. Pass the request body (same format as before)");
  console.log("3. Return the result");
  console.log("");
  console.log("Example request body:");
  console.log(JSON.stringify({
    name: "My Token",
    symbol: "MTK",
    creatorWallet: "0x1234567890123456789012345678901234567890",
    description: "A cool token",
    imageUrl: "https://example.com/image.png",
    devBuyEth: 0.01,
    vault: { percentage: 10, lockupDays: 30 },
    source: "my-app",
  }, null, 2));
}

// Run demo if executed directly
if (require.main === module) {
  demo();
}
