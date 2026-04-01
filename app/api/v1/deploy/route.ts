import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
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
 * 
 * Response:
 * - success: boolean
 * - tokenAddress: Deployed token contract address
 * - txHash: Deployment transaction hash
 * - urls: Object with clankerWorld and basescan URLs
 */

// Wallet configuration
const ADMIN_WALLET = process.env.ADMIN_WALLET_ADDRESS as Hex;
const BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Hex;
const TOKENS_GAS_WALLET_PRIVATE_KEY = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY as Hex;
const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY;

if (!TOKENS_GAS_WALLET_PRIVATE_KEY) {
  console.warn("Warning: TOKENS_GAS_WALLET_PRIVATE_KEY not set in environment variables. API-based token deployment will not function.");
}

if (!DEPLOY_API_KEY) {
  console.warn("Warning: DEPLOY_API_KEY not set in environment variables. API will be unprotected.");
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
  
  // Optional vault configuration
  vault?: {
    percentage: number;      // Percentage of tokens to vault (1-100)
    lockupDays: number;      // Lockup duration in days (minimum 7)
    vestingDays?: number;    // Optional vesting duration in days after lockup
  };
  
  // Optional fee type (defaults to "dynamic")
  feeType?: "static" | "dynamic";
  
  // Optional source tracking
  source?: string;
  sourceUserId?: string;

  // Token source: "minidev" (built via MiniDev) or "external" (pre-existing app)
  tokenSource?: "minidev" | "external";

  // Dune revenue query ID (for external apps tracking revenue)
  duneQueryId?: string;

  // App URL for external apps (shown as preview iframe on token page)
  appUrl?: string;

  // Optional agent token flag (true if this is a user's agent token vs app token)
  isAgentToken?: boolean;
  
  // Creator social accounts (verified via Privy OAuth)
  creatorFarcasterFid?: number;
  creatorFarcasterUsername?: string;
  creatorTwitterHandle?: string;
  creatorTwitterUserId?: string;
}

export async function POST(request: NextRequest) {
  // Check authentication - require DEPLOY_API_KEY
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "");
  
  if (!apiKey || apiKey !== DEPLOY_API_KEY) {
    return NextResponse.json(
      {
        error: "Unauthorized",
        message: "Invalid or missing API key. Please provide a valid Authorization header with your DEPLOY_API_KEY.",
      },
      { status: 401 }
    );
  }
  
  // Check if gas wallet is configured
  if (!TOKENS_GAS_WALLET_PRIVATE_KEY) {
    return NextResponse.json(
      {
        error: "Server configuration error",
        message: "Gas wallet not configured. Please contact administrator.",
      },
      { status: 503 }
    );
  }
  
  const clientIp = getClientIp(request);
  
  // Rate limiting per API key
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

    // Create account from gas wallet private key (used to pay gas fees)
    const account = privateKeyToAccount(TOKENS_GAS_WALLET_PRIVATE_KEY);

    // Create clients - prefer Alchemy for reliability, fallback to public RPC
    const alchemyKey = process.env.ALCHEMY_API_KEY;
    const rpcUrl = process.env.BASE_RPC_URL 
      || (alchemyKey ? `https://base-mainnet.g.alchemy.com/v2/${alchemyKey}` : null)
      || "https://base.publicnode.com";
    
    console.log(`[API v1] Using RPC: ${rpcUrl.includes('alchemy') ? 'Alchemy' : rpcUrl.includes('publicnode') ? 'PublicNode' : 'Custom'}`);
    
    const publicClient = createPublicClient({
      chain: base,
      transport: http(rpcUrl, { timeout: 60_000 }), // 60 second timeout
    });

    const walletClient = createWalletClient({
      account,
      chain: base,
      transport: http(rpcUrl, { timeout: 60_000 }), // 60 second timeout
    });

    // Check for pending transactions before deployment
    const [confirmedNonce, pendingNonce] = await Promise.all([
      publicClient.getTransactionCount({ address: account.address }),
      publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' }),
    ]);
    
    console.log(`[API v1] Wallet ${account.address} - Confirmed nonce: ${confirmedNonce}, Pending nonce: ${pendingNonce}`);
    
    if (pendingNonce > confirmedNonce) {
      console.warn(`[API v1] Warning: ${pendingNonce - confirmedNonce} pending transaction(s) detected. Waiting for them to clear...`);
      // Wait a bit for pending transactions to clear
      const maxWait = 30000; // 30 seconds max
      const checkInterval = 3000; // Check every 3 seconds
      let waited = 0;
      
      while (waited < maxWait) {
        await new Promise(r => setTimeout(r, checkInterval));
        waited += checkInterval;
        
        const currentPending = await publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' });
        const currentConfirmed = await publicClient.getTransactionCount({ address: account.address });
        
        if (currentPending === currentConfirmed) {
          console.log(`[API v1] Pending transactions cleared after ${waited}ms`);
          break;
        }
        console.log(`[API v1] Still waiting... (pending: ${currentPending}, confirmed: ${currentConfirmed})`);
      }
      
      // Check one more time
      const finalPending = await publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' });
      const finalConfirmed = await publicClient.getTransactionCount({ address: account.address });
      
      if (finalPending > finalConfirmed) {
        return NextResponse.json(
          { 
            error: "Pending transaction detected", 
            message: `There are ${finalPending - finalConfirmed} pending transaction(s). Please wait a few minutes and try again.`,
            pendingCount: finalPending - finalConfirmed,
          },
          { status: 503 }
        );
      }
    }

    // Initialize Clanker SDK
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const clanker = new ClankerV4({
      publicClient: publicClient as any,
      wallet: walletClient as any,
    });

    // Build social media URLs array
    const socialMediaUrls: { platform: string; url: string }[] = [];
    if (body.website) socialMediaUrls.push({ platform: "website", url: body.website });
    if (body.twitter) socialMediaUrls.push({ platform: "twitter", url: body.twitter });
    if (body.telegram) socialMediaUrls.push({ platform: "telegram", url: body.telegram });
    if (body.farcaster) socialMediaUrls.push({ platform: "farcaster", url: body.farcaster });

    // Determine fee configuration (default to dynamic)
    // Clanker recommended config: https://clanker.gitbook.io/clanker-documentation/references/core-contracts/v4/clankerhook/clankerhookdynamicfee
    const feeType = body.feeType || "dynamic";
    const feeConfig = feeType === "static" 
      ? {
          type: "static" as const,
          clankerFee: 100, // 1%
          pairedFee: 100,  // 1%
        }
      : {
          type: "dynamic" as const,
          baseFee: 10000,                   // 1% minimum (like MINI token)
          maxFee: 30000,                    // 3% maximum (like MINI token)
          referenceTickFilterPeriod: 30,   // 30 seconds (Clanker recommended)
          resetPeriod: 120,                // 2 minutes (Clanker recommended)
          resetTickFilter: 200,            // 2% price movement (Clanker recommended)
          feeControlNumerator: 500000000,  // 500M (Clanker recommended)
          decayFilterBps: 7500,            // 75% decay (Clanker recommended)
        };

    // Build token configuration
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tokenConfig: any = {
      name: body.name.trim(),
      symbol: body.symbol.trim().toUpperCase(),
      tokenAdmin: account.address,

      // Fee configuration (dynamic by default)
      fees: feeConfig,

      // Pool configuration - WETH with ~$27K starting market cap (Clanker default)
      pool: {
        pairedToken: "0x4200000000000000000000000000000000000006", // WETH on Base
        tickIfToken0IsClanker: -230_400, // Clanker SDK default: ~$27K market cap
        positions: STANDARD_POSITIONS,
      },

      // Rewards split: 40% creator, 10% buyback, 50% platform
      rewards: {
        recipients: [
          {
            recipient: body.creatorWallet as Hex,
            admin: body.creatorWallet as Hex,
            bps: 4_000, // 40%
            feeIn: "Paired",
          },
          {
            recipient: BUYBACK_WALLET as Hex,
            admin: (ADMIN_WALLET || account.address) as Hex,
            bps: 1_000, // 10% MINI buyback
            feeIn: "Paired",
          },
          {
            recipient: (ADMIN_WALLET || account.address) as Hex,
            admin: (ADMIN_WALLET || account.address) as Hex,
            bps: 5_000, // 50%
            feeIn: "Paired",
          },
        ],
      },

      // Context for tracking
      context: {
        interface: "Tokens-API",
        platform: body.source || "external",
        id: body.sourceUserId || undefined,
      },
      
      // MEV protection with sniper auction (like MINI token)
      // 80% starting fee, 5% ending fee, 15 second decay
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
    if (body.description || socialMediaUrls.length > 0) {
      tokenConfig.metadata = {
        description: body.description,
        socialMediaUrls: socialMediaUrls.length > 0 ? socialMediaUrls : undefined,
      };
    }

    // Add vault configuration if provided
    if (body.vault && body.vault.percentage > 0) {
      // Validate vault percentage (1-100)
      const vaultPercentage = Math.min(Math.max(body.vault.percentage, 1), 100);
      
      // Ensure minimum 7 days lockup
      const lockupDays = Math.max(body.vault.lockupDays || 7, 7);
      
      // Vesting days (default 0 for immediate unlock after lockup)
      const vestingDays = body.vault.vestingDays || 0;
      
      // SDK expects lockupDays and vestingDays (not seconds)
      tokenConfig.vault = {
        percentage: vaultPercentage,
        lockupDays: lockupDays,
        vestingDays: vestingDays,
      };
      
      console.log(`[API v1] Vault configured: ${vaultPercentage}% locked for ${lockupDays} days, vesting ${vestingDays} days`);
    }

    console.log(`[API v1] Deploying token: ${tokenConfig.name} (${tokenConfig.symbol}) for ${body.creatorWallet} from IP ${clientIp}`);

    // Deploy the token with retry logic for transient failures
    const MAX_RETRIES = 3;
    let lastError: unknown = null;
    let deployResult: { txHash: string; waitForTransaction: () => Promise<any>; error?: unknown } | null = null;
    
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`[API v1] Deployment attempt ${attempt}/${MAX_RETRIES}`);
        const result = await clanker.deploy(tokenConfig);
        
        if (result.error) {
          const errorStr = String(result.error);
          // Don't retry on contract reverts - these are real errors
          if (errorStr.includes('reverted') || errorStr.includes('execution reverted')) {
            console.error("[API v1] Contract reverted, not retrying:", result.error);
            return NextResponse.json(
              { error: "Deployment failed", message: errorStr },
              { status: 500 }
            );
          }
          // Retry on timeout or transient errors
          if (errorStr.includes('timeout') || errorStr.includes('took too long')) {
            console.warn(`[API v1] Attempt ${attempt} timed out, ${attempt < MAX_RETRIES ? 'retrying...' : 'giving up'}`);
            lastError = result.error;
            if (attempt < MAX_RETRIES) {
              await new Promise(r => setTimeout(r, 2000 * attempt)); // Exponential backoff
              continue;
            }
          }
          // Unknown error - don't retry
          console.error("[API v1] Deployment error:", result.error);
          return NextResponse.json(
            { error: "Deployment failed", message: errorStr },
            { status: 500 }
          );
        }
        
        deployResult = result;
        break;
      } catch (err) {
        const errorStr = String(err);
        if (errorStr.includes('timeout') || errorStr.includes('took too long') || errorStr.includes('ETIMEDOUT')) {
          console.warn(`[API v1] Attempt ${attempt} threw timeout error, ${attempt < MAX_RETRIES ? 'retrying...' : 'giving up'}`);
          lastError = err;
          if (attempt < MAX_RETRIES) {
            await new Promise(r => setTimeout(r, 2000 * attempt)); // Exponential backoff
            continue;
          }
        }
        throw err;
      }
    }
    
    if (!deployResult) {
      console.error("[API v1] All deployment attempts failed:", lastError);
      return NextResponse.json(
        { error: "Deployment failed after retries", message: String(lastError) },
        { status: 500 }
      );
    }
    
    const { txHash, waitForTransaction } = deployResult;

    console.log("[API v1] Transaction submitted:", txHash);

    // Wait for transaction confirmation - now includes poolId and other deployment info
    const deploymentResult = await waitForTransaction();
    const { address, blockNumber, poolId, poolHook, locker, mevModule, pairedToken, extensions } = deploymentResult;

    console.log("[API v1] Token deployed at:", address, "poolId:", poolId);

    // Save to database
    try {
      // Get or create user entry for API deployments
      let userId: string;
      
      // Check if user with this wallet already exists
      const existingUser = await db
        .select()
        .from(users)
        .where(eq(users.walletAddress, body.creatorWallet))
        .limit(1);

      if (existingUser.length > 0) {
        userId = existingUser[0].id;
        // Update last login
        await db
          .update(users)
          .set({ lastLoginAt: new Date() })
          .where(eq(users.id, userId));
        console.log("[API v1] Using existing user:", userId);
      } else {
        // Create new user
        const apiUserId = `api_${body.source || "external"}_${nanoid(8)}`;
        const newUser = await db
          .insert(users)
          .values({
            id: apiUserId,
            walletAddress: body.creatorWallet,
            lastLoginAt: new Date(),
          })
          .returning();
        userId = newUser[0].id;
        console.log("[API v1] New user created:", userId);
      }

      // Save deployed token with comprehensive ClankerV4 data from actual deployment
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,
        
        // Core token info
        tokenAddress: address as string,
        name: body.name.trim(),
        symbol: body.symbol.trim().toUpperCase(),
        decimals: 18,
        totalSupply: "100000000000000000000000000000", // 100B with 18 decimals
        blockNumber: blockNumber,
        
        // Deployment info
        txHash: txHash as string,
        deployerAddress: account.address as string,
        tokenAdmin: body.creatorWallet,
        originalAdmin: body.creatorWallet,
        
        // Metadata
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: socialMediaUrls.length > 0 ? socialMediaUrls : null,
        
        // Pool config - from actual deployment result
        poolId: poolId as string,
        pairedToken: pairedToken as string,
        poolHook: poolHook as string,
        locker: locker as string,
        
        // Fee config
        feeType: tokenConfig.fees?.type || "dynamic",
        feeConfig: tokenConfig.fees || null,
        rewardRecipients: tokenConfig.rewards?.recipients || null,
        
        // MEV protection - from actual deployment result
        mevProtectionType: "timeDelay",
        mevModule: mevModule as string,
        
        // Extensions - from actual deployment result
        extensions: extensions?.map((e: unknown) => e as string) || null,
        
        // Vault extension
        vaultPercentage: body.vault?.percentage || null,
        vaultLockupSeconds: body.vault?.lockupDays ? body.vault.lockupDays * 24 * 60 * 60 : null,
        vaultVestingSeconds: body.vault?.vestingDays ? body.vault.vestingDays * 24 * 60 * 60 : null,
        vaultAddress: body.vault?.percentage ? "0xAc94FBBd8FE7Ca4ce453d8B589aC4f2A367c6105" : null,
        
        // Context & tracking
        contextInterface: "tokens.fun",
        contextPlatform: "api",
        source: body.source || "api",
        sourceUserId: body.sourceUserId || null,
        
        // Status
        isVerified: false,
        isActive: true,
        isAgentToken: body.isAgentToken || false,
        
        // Creator social accounts (verified via Privy OAuth)
        creatorFarcasterFid: body.creatorFarcasterFid || null,
        creatorFarcasterUsername: body.creatorFarcasterUsername || null,
        creatorTwitterHandle: body.creatorTwitterHandle || null,
        creatorTwitterUserId: body.creatorTwitterUserId || null,

        // Token source, app URL & Dune revenue tracking
        tokenSource: body.tokenSource || "minidev",
        appUrl: body.appUrl || null,
        duneQueryIds: body.duneQueryId ? [body.duneQueryId] : null,

        deployedAt: new Date(),
      });

      console.log("[API v1] Token saved to database");
    } catch (dbError) {
      console.error("[API v1] Failed to save token to database:", dbError);
      // Don't fail the request if DB save fails - token is already deployed
    }

    // Return success response
    return NextResponse.json({
      success: true,
      tokenAddress: address,
      txHash,
      urls: {
        tokensfun: `https://tokens.fun/coin/${address}`,
        basescan: `https://basescan.org/address/${address}`,
      },
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { route: "v1-deploy" } });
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
export async function GET(request: NextRequest) {
  // Gate docs behind API key
  const apiKey = request.headers.get("authorization")?.replace("Bearer ", "")
    || request.headers.get("x-api-key");
  if (!apiKey || !DEPLOY_API_KEY || apiKey !== DEPLOY_API_KEY) {
    return NextResponse.json({ status: "operational" });
  }
  return NextResponse.json({
    name: "Tokens.fun Token Deployment API",
    version: "1.0.0",
    status: "operational",
    documentation: {
      endpoint: "POST /api/v1/deploy",
      description: "Deploy a new token on Base via Clanker",
      authentication: {
        type: "Bearer Token",
        header: "Authorization: Bearer YOUR_DEPLOY_API_KEY",
        note: "Contact admin for API key",
      },
      rateLimits: {
        note: "No rate limits for API key holders",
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
        source: "Source application name for tracking (string)",
        sourceUserId: "User ID from source application (string)",
        tokenSource: "'minidev' or 'external' — indicates if token is for a MiniDev-built app or an existing app (default: 'minidev')",
        duneQueryId: "Dune Analytics revenue query ID for tracking app revenue (string)",
        appUrl: "URL of the existing app — shown as interactive preview on the token page (string)",
      },
      response: {
        success: "boolean",
        tokenAddress: "Deployed token contract address",
        txHash: "Deployment transaction hash",
        urls: {
          tokensfun: "Token page on tokens.fun",
          basescan: "Contract on BaseScan",
        },
      },
      example: {
        request: {
          name: "My Token",
          symbol: "MTK",
          creatorWallet: "0x1234567890123456789012345678901234567890",
          description: "A cool token",
          imageUrl: "https://example.com/image.png",
        },
      },
    },
  });
}
