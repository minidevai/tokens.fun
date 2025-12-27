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
import { Clanker } from "clanker-sdk/v4";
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
  devBuy?: {
    ethAmount: number;
  };
  privyUser?: {
    id: string;
    walletAddress?: string;
    email?: string;
    privyDid?: string;
  };
}

// Standard pool positions for meme/community tokens
const STANDARD_POSITIONS = [
  {
    tickLower: -423_800,
    tickUpper: -318_400,
    positionBps: 9500, // 95% of liquidity
  },
  {
    tickLower: -318_400,
    tickUpper: -100_000,
    positionBps: 500, // 5% of liquidity
  },
];

export async function POST(request: NextRequest) {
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

    // Create clients
    const publicClient = createPublicClient({
      chain: base,
      transport: http(),
    });

    const walletClient = createWalletClient({
      account,
      chain: base,
      transport: http(),
    });

    // Initialize Clanker SDK - use any to bypass strict type checking
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const clanker = new Clanker({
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

      // Static fees - 1% (not configurable as per requirements)
      fees: {
        type: "static",
        clankerFee: 100, // 1% when buying
        pairedFee: 100,  // 1% when selling
      },

      // Pool configuration - WETH with ~10 ETH market cap (not user configurable)
      pool: {
        pairedToken: "0x4200000000000000000000000000000000000006", // WETH on Base
        tickIfToken0IsClanker: -423_800, // ~10 ETH market cap
        positions: STANDARD_POSITIONS,
      },

      // Rewards split: 40% to user, 60% to admin
      rewards: {
        recipients: [
          {
            recipient: body.userWalletAddress as Hex,
            admin: body.userWalletAddress as Hex,
            bps: 4_000, // 40%
            token: "Both",
          },
          {
            recipient: ADMIN_WALLET || account.address,
            admin: ADMIN_WALLET || account.address,
            bps: 6_000, // 60%
            token: "Both",
          },
        ],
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
        interface: body.context.interface || "Crystals",
        platform: body.context.platform || undefined,
        messageId: body.context.messageId || undefined,
        id: body.context.id || undefined,
      };
    }

    // Add dev buy if enabled
    if (body.devBuy && body.devBuy.ethAmount > 0) {
      tokenConfig.devBuy = {
        ethAmount: body.devBuy.ethAmount,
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

      // Save deployed token with user reference
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,
        tokenAddress: address as string,
        name: body.name,
        symbol: body.symbol,
        txHash: txHash as string,
        deployerAddress: account.address as string,
        userWalletAddress: body.userWalletAddress,
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: body.socialMediaUrls?.filter((url) => url.trim()) || null,
        contextPlatform: body.context?.platform || null,
        contextMessageId: body.context?.messageId || null,
        contextUserId: body.context?.id || null,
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
      clankerWorldUrl: `https://clanker.world/clanker/${address}`,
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
}
