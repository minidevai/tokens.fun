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
import {
  checkRateLimit,
  getClientIp,
  createRateLimitHeaders,
  type RateLimitConfig,
} from "@/lib/rateLimit";

/**
 * Public Token Deployment API
 * 
 * ⚠️ DEPRECATION NOTICE:
 * This endpoint uses an admin private key for deployment, which means:
 * - The admin wallet appears as the on-chain creator (not the user)
 * - Users don't have direct control over their tokens
 * - This is a centralized approach
 * 
 * RECOMMENDED ALTERNATIVE:
 * For better security and user control, integrate with our client-side deployment:
 * 1. Use Privy for wallet authentication
 * 2. Import useTokenDeployment hook from @/hooks/useTokenDeployment
 * 3. Let users sign transactions with their own wallets
 * 4. Users appear as the actual on-chain creator
 * 
 * This endpoint is maintained for backward compatibility only.
 * 
 * Rate Limits:
 * - 5 requests per hour per IP address
 * - 20 requests per day per IP address
 * 
 * Required fields:
 * - name: Token name (string)
 * - symbol: Token symbol/ticker (string)
 * - creatorWallet: Creator's wallet address that receives 40% of fees (string, 0x...)
 * 
 * Optional fields:
 * - description: Token description (string)
 * - imageUrl: URL to token image (string)
 * - website: Website URL (string)
 * - twitter: Twitter/X URL (string)
 * - telegram: Telegram URL (string)
 * - farcaster: Farcaster URL (string)
 * - devBuyEth: Amount of ETH for creator's initial buy (number, e.g. 0.01)
 * 
 * Response:
 * - success: boolean
 * - tokenAddress: Deployed token contract address
 * - txHash: Deployment transaction hash
 * - urls: Object with clankerWorld and basescan URLs
 */

// Admin wallet configuration
const ADMIN_WALLET = process.env.ADMIN_WALLET_ADDRESS as Hex;
const ADMIN_PRIVATE_KEY = process.env.ADMIN_PRIVATE_KEY as Hex;
const API_SECRET = process.env.API_SECRET;

if (!ADMIN_PRIVATE_KEY) {
  console.warn("Warning: ADMIN_PRIVATE_KEY not set in environment variables. This deprecated route will not function.");
}

if (!API_SECRET) {
  console.warn("Warning: API_SECRET not set in environment variables. API will be unprotected.");
}

// Rate limit configurations
const HOURLY_RATE_LIMIT: RateLimitConfig = {
  maxRequests: 5,
  windowSeconds: 60 * 60, // 1 hour
  keyPrefix: "deploy-hourly",
};

const DAILY_RATE_LIMIT: RateLimitConfig = {
  maxRequests: 20,
  windowSeconds: 24 * 60 * 60, // 24 hours
  keyPrefix: "deploy-daily",
};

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
  
  // Optional source tracking
  source?: string;
  sourceUserId?: string;
}

export async function POST(request: NextRequest) {
  // Check authentication
  const authHeader = request.headers.get("authorization");
  const apiSecret = authHeader?.replace("Bearer ", "");
  
  if (!apiSecret || apiSecret !== API_SECRET) {
    return NextResponse.json(
      {
        error: "Unauthorized",
        message: "Invalid or missing API secret. Please provide a valid Authorization header.",
      },
      { status: 401 }
    );
  }
  
  const clientIp = getClientIp(request);
  
  // Check hourly rate limit
  const hourlyResult = checkRateLimit(clientIp, HOURLY_RATE_LIMIT);
  if (!hourlyResult.success) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded",
        message: `Too many requests. Please try again in ${hourlyResult.retryAfterSeconds} seconds.`,
        retryAfter: hourlyResult.retryAfterSeconds,
      },
      {
        status: 429,
        headers: createRateLimitHeaders(hourlyResult, HOURLY_RATE_LIMIT.maxRequests),
      }
    );
  }
  
  // Check daily rate limit
  const dailyResult = checkRateLimit(clientIp, DAILY_RATE_LIMIT);
  if (!dailyResult.success) {
    return NextResponse.json(
      {
        error: "Daily rate limit exceeded",
        message: `You have reached the daily limit of ${DAILY_RATE_LIMIT.maxRequests} deployments. Please try again tomorrow.`,
        retryAfter: dailyResult.retryAfterSeconds,
      },
      {
        status: 429,
        headers: createRateLimitHeaders(dailyResult, DAILY_RATE_LIMIT.maxRequests),
      }
    );
  }

  try {
    const body: PublicDeployRequest = await request.json();

    // Validate required fields
    if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return NextResponse.json(
        { error: "Invalid request", message: "Token name is required" },
        { status: 400 }
      );
    }

    if (!body.symbol || typeof body.symbol !== "string" || body.symbol.trim().length === 0) {
      return NextResponse.json(
        { error: "Invalid request", message: "Token symbol is required" },
        { status: 400 }
      );
    }

    if (!body.creatorWallet || typeof body.creatorWallet !== "string") {
      return NextResponse.json(
        { error: "Invalid request", message: "Creator wallet address is required" },
        { status: 400 }
      );
    }

    // Validate wallet address format
    if (!body.creatorWallet.startsWith("0x") || body.creatorWallet.length !== 42) {
      return NextResponse.json(
        { error: "Invalid request", message: "Creator wallet must be a valid Ethereum address (0x...)" },
        { status: 400 }
      );
    }

    // Validate symbol length
    if (body.symbol.length > 10) {
      return NextResponse.json(
        { error: "Invalid request", message: "Token symbol must be 10 characters or less" },
        { status: 400 }
      );
    }

    // Validate name length
    if (body.name.length > 50) {
      return NextResponse.json(
        { error: "Invalid request", message: "Token name must be 50 characters or less" },
        { status: 400 }
      );
    }

    // Validate dev buy amount if provided
    if (body.devBuyEth !== undefined) {
      if (typeof body.devBuyEth !== "number" || body.devBuyEth < 0 || body.devBuyEth > 10) {
        return NextResponse.json(
          { error: "Invalid request", message: "Dev buy amount must be between 0 and 10 ETH" },
          { status: 400 }
        );
      }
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

    // Initialize Clanker SDK
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const clanker = new Clanker({
      publicClient: publicClient as any,
      wallet: walletClient as any,
    });

    // Build social media URLs array
    const socialMediaUrls: { platform: string; url: string }[] = [];
    if (body.website) socialMediaUrls.push({ platform: "website", url: body.website });
    if (body.twitter) socialMediaUrls.push({ platform: "twitter", url: body.twitter });
    if (body.telegram) socialMediaUrls.push({ platform: "telegram", url: body.telegram });
    if (body.farcaster) socialMediaUrls.push({ platform: "farcaster", url: body.farcaster });

    // Build token configuration
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tokenConfig: any = {
      name: body.name.trim(),
      symbol: body.symbol.trim().toUpperCase(),
      tokenAdmin: account.address,

      // Static fees - 1%
      fees: {
        type: "static",
        clankerFee: 100,
        pairedFee: 100,
      },

      // Pool configuration - WETH with ~10 ETH market cap
      pool: {
        pairedToken: "0x4200000000000000000000000000000000000006", // WETH on Base
        tickIfToken0IsClanker: -423_800,
        positions: STANDARD_POSITIONS,
      },

      // Rewards split: 40% to creator, 60% to platform
      rewards: {
        recipients: [
          {
            recipient: body.creatorWallet as Hex,
            admin: body.creatorWallet as Hex,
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

      // Context for tracking
      context: {
        interface: "Crystals-API",
        platform: body.source || "external",
        id: body.sourceUserId || undefined,
      },
    };

    // Add image if provided
    if (body.imageUrl) {
      tokenConfig.image = body.imageUrl;
    }

    // Add metadata if provided
    if (body.description || socialMediaUrls.length > 0) {
      tokenConfig.metadata = {
        description: body.description,
        socialMediaUrls: socialMediaUrls.length > 0 ? socialMediaUrls : undefined,
      };
    }

    // Add dev buy if provided
    if (body.devBuyEth && body.devBuyEth > 0) {
      tokenConfig.devBuy = {
        ethAmount: body.devBuyEth,
      };
    }

    console.log(`[API v1] Deploying token: ${tokenConfig.name} (${tokenConfig.symbol}) for ${body.creatorWallet} from IP ${clientIp}`);

    // Deploy the token
    const { txHash, waitForTransaction, error } = await clanker.deploy(tokenConfig);

    if (error) {
      console.error("[API v1] Deployment error:", error);
      return NextResponse.json(
        { error: "Deployment failed", message: String(error) },
        { status: 500 }
      );
    }

    console.log("[API v1] Transaction submitted:", txHash);

    // Wait for transaction confirmation
    const { address } = await waitForTransaction();

    console.log("[API v1] Token deployed at:", address);

    // Save to database
    try {
      // Create user entry for API deployments
      const apiUserId = `api_${body.source || "external"}_${nanoid(8)}`;
      
      const newUser = await db
        .insert(users)
        .values({
          id: apiUserId,
          walletAddress: body.creatorWallet,
          lastLoginAt: new Date(),
        })
        .returning();

      // Save deployed token
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId: newUser[0].id,
        tokenAddress: address as string,
        name: body.name.trim(),
        symbol: body.symbol.trim().toUpperCase(),
        txHash: txHash as string,
        deployerAddress: account.address as string,
        userWalletAddress: body.creatorWallet,
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: socialMediaUrls.map(s => s.url) || null,
        contextPlatform: body.source || "api",
        contextUserId: body.sourceUserId || null,
      });

      console.log("[API v1] Token saved to database");
    } catch (dbError) {
      console.error("[API v1] Failed to save token to database:", dbError);
      // Don't fail the request if DB save fails - token is already deployed
    }

    // Return success response with rate limit headers
    return NextResponse.json(
      {
        success: true,
        tokenAddress: address,
        txHash,
        urls: {
          clankerWorld: `https://clanker.world/clanker/${address}`,
          basescan: `https://basescan.org/address/${address}`,
          crystals: `https://crystals.fun/coin/${address}`,
        },
      },
      {
        headers: {
          ...createRateLimitHeaders(hourlyResult, HOURLY_RATE_LIMIT.maxRequests),
        },
      }
    );
  } catch (error) {
    console.error("[API v1] Token deployment error:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        message: error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

// GET endpoint for API documentation/health check
export async function GET() {
  return NextResponse.json({
    name: "Crystals Token Deployment API",
    version: "1.0.0",
    status: "operational",
    documentation: {
      endpoint: "POST /api/v1/deploy",
      description: "Deploy a new token on Base via Clanker",
      authentication: {
        type: "Bearer Token",
        header: "Authorization: Bearer YOUR_API_SECRET",
        note: "Contact admin for API secret",
      },
      rateLimits: {
        hourly: `${HOURLY_RATE_LIMIT.maxRequests} requests per hour`,
        daily: `${DAILY_RATE_LIMIT.maxRequests} requests per day`,
      },
      requiredFields: {
        name: "Token name (string, max 50 chars)",
        symbol: "Token symbol (string, max 10 chars)",
        creatorWallet: "Creator's wallet address (0x...)",
      },
      optionalFields: {
        description: "Token description (string)",
        imageUrl: "URL to token image (string)",
        website: "Website URL (string)",
        twitter: "Twitter/X URL (string)",
        telegram: "Telegram URL (string)",
        farcaster: "Farcaster URL (string)",
        devBuyEth: "Initial buy amount in ETH (number, 0-10)",
        source: "Source application name for tracking (string)",
        sourceUserId: "User ID from source application (string)",
      },
      response: {
        success: "boolean",
        tokenAddress: "Deployed token contract address",
        txHash: "Deployment transaction hash",
        urls: {
          clankerWorld: "Token page on clanker.world",
          basescan: "Contract on BaseScan",
          crystals: "Token page on crystals.fun",
        },
      },
      example: {
        request: {
          name: "My Token",
          symbol: "MTK",
          creatorWallet: "0x1234567890123456789012345678901234567890",
          description: "A cool token",
          imageUrl: "https://example.com/image.png",
          devBuyEth: 0.01,
        },
      },
    },
  });
}
