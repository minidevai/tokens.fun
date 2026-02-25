/**
 * @deprecated This route uses admin private key for deployment.
 * New deployments should use client-side signing via the ClankerTokenModal component.
 * This route is kept for backward compatibility with existing integrations.
 * 
 * For new implementations, users should:
 * 1. Connect their wallet via Privy
 * 2. Use the useTokenDeployment hook for client-side deployment
 * 3. Sign transactions with their own wallet
 * 
 * This ensures users appear as the on-chain creator and have full control.
 */

import { NextRequest, NextResponse } from "next/server";
import { ClankerV4 } from "@/sdk";
import {
  createWalletClient,
  createPublicClient,
  http,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";

// Admin wallet configuration
const ADMIN_WALLET = process.env.ADMIN_WALLET_ADDRESS as Hex;
const BUYBACK_WALLET = process.env.BUYBACK_WALLET_ADDRESS as Hex;
const ADMIN_PRIVATE_KEY = process.env.ADMIN_PRIVATE_KEY as Hex;

if (!ADMIN_WALLET) {
  console.warn("Warning: ADMIN_WALLET_ADDRESS not set in environment variables");
}

if (!ADMIN_PRIVATE_KEY) {
  console.warn("Warning: ADMIN_PRIVATE_KEY not set in environment variables. This deprecated route will not function.");
}

interface DeployTokenRequest {
  name: string;
  symbol: string;
  userWalletAddress: string;
  description?: string;
  socialMediaUrls?: string[];
  imageUrl?: string;
  context?: {
    interface?: string;
    platform?: string;
    messageId?: string;
    id?: string;
  };
  privyUser?: {
    id: string;
    walletAddress?: string;
    email?: string;
    privyDid?: string;
  };
}

// Liquidity staircase matching Clanker's official SDK "Project" positions
// From: https://github.com/clanker-devco/clanker-sdk/blob/main/src/constants.ts
// Starting tick: -230400 (~$27K market cap)
const STANDARD_POSITIONS = [
  {
    tickLower: -230_400, // ~$27K market cap (starting tick)
    tickUpper: -214_000, // ~$130K market cap
    positionBps: 1000, // 10% - initial trading range
  },
  {
    tickLower: -214_000, // ~$130K market cap
    tickUpper: -155_000, // ~$50M market cap
    positionBps: 5000, // 50% - early pump range (main liquidity)
  },
  {
    tickLower: -202_000, // ~$450K market cap
    tickUpper: -155_000, // ~$50M market cap
    positionBps: 1500, // 15% - mid pump range
  },
  {
    tickLower: -155_000, // ~$50M market cap
    tickUpper: -120_000, // ~$1.5B market cap
    positionBps: 2000, // 20% - significant appreciation
  },
  {
    tickLower: -141_000, // ~$200M market cap
    tickUpper: -120_000, // ~$1.5B market cap
    positionBps: 500, // 5% - moon territory
  },
];

export async function POST(request: NextRequest) {
  // DISABLED: This endpoint is deprecated and disabled for security reasons.
  // It previously allowed unauthenticated token deployment using admin private key.
  // Use client-side deployment with user wallet signing instead.
  return NextResponse.json(
    {
      error: "Endpoint disabled",
      message: "This endpoint has been disabled for security. Use client-side deployment instead.",
    },
    { status: 410 } // 410 Gone
  );

  /* DISABLED CODE - DO NOT ENABLE WITHOUT AUTHENTICATION
  console.warn("[DEPRECATED] /api/deploy-token is deprecated. Use client-side deployment with user wallet signing instead.");
  
  try {
    const body: DeployTokenRequest = await request.json();

    // Validate required fields
    if (!body.name || !body.symbol || !body.userWalletAddress) {
      return NextResponse.json(
        { error: "Missing required fields: name, symbol, userWalletAddress" },
        { status: 400 }
      );
    }

    // Validate wallet address format
    if (!body.userWalletAddress.startsWith("0x")) {
      return NextResponse.json(
        { error: "Wallet address must start with 0x" },
        { status: 400 }
      );
    }

    // Create account from admin private key
    const account = privateKeyToAccount(ADMIN_PRIVATE_KEY);

    // Create clients - use reliable public RPC
    const rpcUrl = process.env.BASE_RPC_URL || "https://base.publicnode.com";
    
    const publicClient = createPublicClient({
      chain: base,
      transport: http(rpcUrl),
    });

    const walletClient = createWalletClient({
      account,
      chain: base,
      transport: http(rpcUrl),
    });

    // Initialize Clanker SDK - use any to bypass strict type checking
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const clanker = new ClankerV4({
      publicClient: publicClient as any,
      wallet: walletClient as any,
    });

    // Build token configuration
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tokenConfig: any = {
      // Basic token parameters
      name: body.name,
      symbol: body.symbol,
      tokenAdmin: account.address,

      // Dynamic fees - Clanker recommended config
      // See: https://clanker.gitbook.io/clanker-documentation/references/core-contracts/v4/clankerhook/clankerhookdynamicfee
      fees: {
        type: "dynamic",
        baseFee: 10000,                   // 1% minimum (like MINI token)
        maxFee: 30000,                    // 3% maximum (like MINI token)
        referenceTickFilterPeriod: 30,   // 30 seconds (Clanker recommended)
        resetPeriod: 120,                // 2 minutes (Clanker recommended)
        resetTickFilter: 200,            // 2% price movement
        feeControlNumerator: 500000000,  // 500M (Clanker recommended)
        decayFilterBps: 7500,            // 75% decay (Clanker recommended)
      },

      // Pool configuration - WETH with ~$27K starting market cap (Clanker default)
      pool: {
        pairedToken: "0x4200000000000000000000000000000000000006", // WETH on Base
        tickIfToken0IsClanker: -230_400, // Clanker SDK default: ~$27K market cap
        positions: STANDARD_POSITIONS,
      },

      // Rewards split: 40% to user, 50% to admin, 10% to buyback wallet
      rewards: {
        recipients: [
          {
            recipient: body.userWalletAddress as Hex,
            admin: body.userWalletAddress as Hex,
            bps: 4_000, // 40%
            feeIn: "Paired", // WETH only (requires feeConversion locker)
          },
          {
            recipient: ADMIN_WALLET || account.address,
            admin: ADMIN_WALLET || account.address,
            bps: 5_000, // 50%
            feeIn: "Paired", // WETH only (requires feeConversion locker)
          },
          {
            recipient: BUYBACK_WALLET || account.address,
            admin: BUYBACK_WALLET || account.address,
            bps: 1_000, // 10% (for MINI buyback and burn)
            feeIn: "Paired", // WETH only (requires feeConversion locker)
          },
        ],
      },

      // Use feeConversion locker for WETH-only fee payouts
      locker: "feeConversion",
      
      // MEV protection with sniper auction (like MINI token)
      mevProtection: "sniperAuctionV2",
      sniperAuction: {
        startingFee: 800000,   // 80% max MEV LP fee (must not exceed hook's MAX_MEV_LP_FEE)
        endingFee: 50000,      // 5% ending fee
        secondsToDecay: 15,    // 15 seconds (like MINI token)
      },
    };

    // Add image if provided
    if (body.imageUrl) {
      tokenConfig.image = body.imageUrl;
    }

    // Add metadata if provided
    if (body.description || (body.socialMediaUrls && body.socialMediaUrls.length > 0)) {
      tokenConfig.metadata = {
        description: body.description,
        socialMediaUrls: body.socialMediaUrls
          ?.filter((url) => url.trim())
          .map((url) => ({ platform: "other", url })),
      };
    }

    // Add context if provided
    if (body.context) {
      tokenConfig.context = {
        interface: body.context?.interface || "Tokens",
        platform: body.context.platform || undefined,
        messageId: body.context.messageId || undefined,
        id: body.context.id || undefined,
      };
    }

    // No vesting by default (keeping code structure for future use)
    // tokenConfig.vault = {
    //   percentage: 10,
    //   lockupDuration: 2592000, // 30 days
    //   vestingDuration: 2592000, // 30 days
    //   recipient: account.address,
    // };

    console.log("Deploying token with config:", {
      name: tokenConfig.name,
      symbol: tokenConfig.symbol,
      admin: tokenConfig.tokenAdmin,
    });

    // Deploy the token
    const { txHash, waitForTransaction, error } = await clanker.deploy(tokenConfig);

    if (error) {
      console.error("Deployment error:", error);
      return NextResponse.json(
        { error: `Deployment failed: ${error}` },
        { status: 500 }
      );
    }

    console.log("Transaction submitted:", txHash);

    // Wait for transaction confirmation
    const { address } = await waitForTransaction();

    console.log("Token deployed at:", address);

    // Save to database
    try {
      // Get or create user
      let userId: string;
      
      if (body.privyUser?.id) {
        // Check if user exists
        const existingUser = await db
          .select()
          .from(users)
          .where(eq(users.id, body.privyUser.id))
          .limit(1);

        if (existingUser.length > 0) {
          userId = existingUser[0].id;
          // Update last login
          await db
            .update(users)
            .set({ lastLoginAt: new Date() })
            .where(eq(users.id, userId));
        } else {
          // Create new user
          const newUser = await db
            .insert(users)
            .values({
              id: body.privyUser.id,
              walletAddress: body.privyUser.walletAddress || body.userWalletAddress,
              email: body.privyUser.email || null,
              privyDid: body.privyUser.privyDid || body.privyUser.id,
              lastLoginAt: new Date(),
            })
            .returning();
          userId = newUser[0].id;
          console.log("New user created:", userId);
        }
      } else {
        // Fallback: create anonymous user with wallet address
        const anonymousId = `anon_${nanoid()}`;
        const newUser = await db
          .insert(users)
          .values({
            id: anonymousId,
            walletAddress: body.userWalletAddress,
            lastLoginAt: new Date(),
          })
          .returning();
        userId = newUser[0].id;
        console.log("Anonymous user created:", userId);
      }

      // Save deployed token with comprehensive ClankerV4 data
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,
        
        // Core token info
        tokenAddress: address as string,
        name: body.name,
        symbol: body.symbol,
        decimals: 18,
        totalSupply: "100000000000000000000000000000",
        
        // Deployment info
        txHash: txHash as string,
        deployerAddress: account.address as string,
        tokenAdmin: body.userWalletAddress,
        originalAdmin: body.userWalletAddress,
        
        // Metadata
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: body.socialMediaUrls?.filter((url) => url.trim()).map(url => ({ platform: "other", url })) || null,
        
        // Pool config
        pairedToken: "0x4200000000000000000000000000000000000006",
        poolHook: "0x73E74c090446ad7c9745EBa3c26F3E1a9680E8CC", // hookStaticFee for deprecated route
        locker: "0x737Ab4Af4f4d2FC4a52D1399f70a33E390499f8E",
        
        // Fee config
        feeType: "static",
        feeConfig: { staticFee: 100 },
        rewardRecipients: tokenConfig.rewards?.recipients || null,
        
        // MEV protection
        mevProtectionType: "timeDelay",
        mevModule: "0x72D44705AcAD6E449d55A00b0653948CCD0d721B",
        
        // Context
        contextInterface: body.context?.interface || "tokens.fun",
        contextPlatform: body.context?.platform || "web",
        contextId: body.context?.id || null,
        
        // Status
        isVerified: false,
        isActive: true,
        deployedAt: new Date(),
      });
      console.log("Token saved to database with userId:", userId);
    } catch (dbError) {
      console.error("Failed to save token to database:", dbError);
      // Don't fail the request if DB save fails
    }

    return NextResponse.json({
      success: true,
      address,
      txHash,
      tokensfunUrl: `https://tokens.fun/coin/${address}`,
      basescanUrl: `https://basescan.org/address/${address}`,
      warning: "This endpoint is deprecated. Please migrate to client-side deployment for better security and user control.",
    });
  } catch (error) {
    console.error("Token deployment error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
  END DISABLED CODE */
}
