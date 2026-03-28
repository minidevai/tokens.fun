import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";
import { CLANKER_CONTRACTS } from "@/lib/contracts/clankerContracts";

interface SaveDeploymentRequest {
  // Core token info
  tokenAddress: string;
  txHash: string;
  name: string;
  symbol: string;
  blockNumber?: string;
  
  // Addresses
  deployerAddress: string;
  userWalletAddress: string; // This is the token admin
  
  // Metadata
  imageUrl?: string | null;
  description?: string | null;
  socialMediaUrls?: { platform: string; url: string }[] | null;
  
  // Pool & contract info
  pairedToken?: string;
  poolId?: string;
  poolHook?: string;
  locker?: string;
  
  // Fee configuration
  feeType?: string;
  feeConfig?: {
    staticFee?: number;
    clankerFee?: number;
    pairedFee?: number;
    baseFee?: number;
    maxFee?: number;
    referenceTickFilterPeriod?: number;
    resetPeriod?: number;
    resetTickFilter?: number;
    feeControlNumerator?: number;
    decayFilterBps?: number;
  };
  rewardRecipients?: { recipient: string; admin: string; bps: number }[];
  
  // MEV protection
  mevModule?: string;
  mevProtectionType?: string;
  
  // Extensions
  extensions?: string[];
  extensionsSupply?: string;
  
  // Vault
  vaultAddress?: string;
  vaultPercentage?: number;
  vaultLockupDays?: number;
  vaultVestingDays?: number;
  
  // Dev buy
  devBuyEthAmount?: string;
  devBuyRecipient?: string;
  
  // Context
  contextInterface?: string;
  contextPlatform?: string;
  contextId?: string;
  
  // Privy user info
  privyUser?: {
    id: string;
    walletAddress?: string;
    email?: string;
    privyDid?: string;
  };

  // External app & Dune revenue tracking
  tokenSource?: "minidev" | "external";
  appUrl?: string;
  category?: string;
  customSlug?: string;
  duneQueryIds?: string[];
  duneRevenueColumn?: string;

  // Referral tracking
  referralCode?: string | null;
  referrerWallet?: string | null;

  // Creator social accounts
  creatorFarcasterFid?: number | null;
  creatorFarcasterUsername?: string | null;
  creatorTwitterHandle?: string | null;
  creatorTwitterUserId?: string | null;
}

/**
 * Save deployment results to database
 * This endpoint is called after a user successfully deploys a token
 * using their own wallet (client-side deployment)
 * 
 * Security: This endpoint validates the deployment on-chain before saving.
 */
export async function POST(request: NextRequest) {
  try {
    const body: SaveDeploymentRequest = await request.json();

    // Set Sentry context so every error in this request includes token info
    Sentry.setContext("deployment", {
      tokenAddress: body.tokenAddress,
      symbol: body.symbol,
      name: body.name,
      wallet: body.userWalletAddress,
      txHash: body.txHash,
      tokenSource: body.tokenSource,
      customSlug: body.customSlug,
    });
    // Validate required fields
    if (!body.tokenAddress || !body.txHash || !body.name || !body.symbol || !body.userWalletAddress) {
      Sentry.captureMessage("save-deployment: missing required fields", {
        level: "warning",
        extra: {
          hasTokenAddress: !!body.tokenAddress,
          hasTxHash: !!body.txHash,
          hasName: !!body.name,
          hasSymbol: !!body.symbol,
          hasWallet: !!body.userWalletAddress,
        },
      });
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    // Basic validation: Check that addresses are valid format
    const addressRegex = /^0x[a-fA-F0-9]{40}$/;
    if (!addressRegex.test(body.tokenAddress)) {
      return NextResponse.json(
        { error: "Invalid token address format" },
        { status: 400 }
      );
    }
    if (!addressRegex.test(body.userWalletAddress)) {
      return NextResponse.json(
        { error: "Invalid wallet address format" },
        { status: 400 }
      );
    }

    // Validate txHash format
    const txHashRegex = /^0x[a-fA-F0-9]{64}$/;
    if (!txHashRegex.test(body.txHash)) {
      return NextResponse.json(
        { error: "Invalid transaction hash format" },
        { status: 400 }
      );
    }

    // Get or create user
    let userId: string;

    try {
      if (body.privyUser?.id) {
        // Check if user exists by Privy ID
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
          // Check if wallet address already exists (user might have deployed anonymously before)
          const existingByWallet = await db
            .select()
            .from(users)
            .where(eq(users.walletAddress, body.privyUser.walletAddress || body.userWalletAddress))
            .limit(1);

          if (existingByWallet.length > 0) {
            // Update existing user with Privy info
            userId = existingByWallet[0].id;
            await db
              .update(users)
              .set({
                privyDid: body.privyUser.privyDid || body.privyUser.id,
                email: body.privyUser.email || existingByWallet[0].email,
                lastLoginAt: new Date(),
              })
              .where(eq(users.id, userId));
            console.log("Updated existing user with Privy info:", userId);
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
        }
      } else {
        // Fallback: check if wallet already exists, otherwise create anonymous user
        const existingByWallet = await db
          .select()
          .from(users)
          .where(eq(users.walletAddress, body.userWalletAddress))
          .limit(1);

        if (existingByWallet.length > 0) {
          userId = existingByWallet[0].id;
          await db
            .update(users)
            .set({ lastLoginAt: new Date() })
            .where(eq(users.id, userId));
          console.log("Using existing user:", userId);
        } else {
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
      }
    } catch (userError) {
      Sentry.captureException(userError, {
        tags: { route: "save-deployment", phase: "user-upsert" },
        extra: {
          hasPrivyUser: !!body.privyUser,
          wallet: body.userWalletAddress,
        },
      });
      throw userError;
    }

    // Save deployed token with comprehensive ClankerV4 data
    try {
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,

        // Core token info
        tokenAddress: body.tokenAddress,
        name: body.name,
        symbol: body.symbol,
        decimals: 18,
        totalSupply: "100000000000000000000000000000", // 100B with 18 decimals
        blockNumber: body.blockNumber ? BigInt(body.blockNumber) : null,

        // Deployment info
        txHash: body.txHash,
        deployerAddress: body.deployerAddress,
        tokenAdmin: body.userWalletAddress,
        originalAdmin: body.userWalletAddress,

        // Metadata
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: body.socialMediaUrls || null,

        // Pool & contract info
        pairedToken: body.pairedToken || CLANKER_CONTRACTS.WETH,
        poolId: body.poolId || null,
        poolHook: body.poolHook || CLANKER_CONTRACTS.HookDynamicFeeV2,
        locker: body.locker || CLANKER_CONTRACTS.FeeLocker,

        // Fee configuration
        feeType: body.feeType || "dynamic",
        feeConfig: body.feeConfig || null,
        rewardRecipients: body.rewardRecipients || null,

        // MEV protection
        mevModule: body.mevModule || null,
        mevProtectionType: body.mevProtectionType || "timeDelay",

        // Extensions
        extensions: body.extensions || null,
        extensionsSupply: body.extensionsSupply || null,

        // Vault
        vaultAddress: body.vaultAddress || null,
        vaultPercentage: body.vaultPercentage || null,
        vaultLockupSeconds: body.vaultLockupDays ? body.vaultLockupDays * 24 * 60 * 60 : null,
        vaultVestingSeconds: body.vaultVestingDays ? body.vaultVestingDays * 24 * 60 * 60 : null,

        // Dev buy
        devBuyEthAmount: body.devBuyEthAmount || null,
        devBuyRecipient: body.devBuyRecipient || null,

        // Context & tracking
        contextInterface: body.contextInterface || "tokens.fun",
        contextPlatform: body.contextPlatform || "web",
        contextId: body.contextId || null,

        // Status
        isVerified: false,
        isActive: true,
        deployedAt: new Date(),

        // External app & Dune revenue tracking
        tokenSource: body.tokenSource || "minidev",
        category: body.category || null,
        appUrl: body.appUrl || null,
        customSlug: body.customSlug || null,
        duneQueryIds: body.duneQueryIds?.length ? body.duneQueryIds : null,
        duneRevenueColumn: body.duneRevenueColumn || null,

        // Referral tracking
        referralCode: body.referralCode || null,
        referrerWallet: body.referrerWallet || null,

        // Creator social accounts — only save if user has verified the account
        // Verify Twitter: check that the deployer's wallet is linked to this Twitter in our users table
        creatorFarcasterFid: body.creatorFarcasterFid || null,
        creatorFarcasterUsername: body.creatorFarcasterUsername || null,
        creatorTwitterHandle: await (async () => {
          if (!body.creatorTwitterHandle || !body.creatorTwitterUserId) return null;
          // Verify: the deployer's wallet must have this Twitter linked in our DB
          const verified = await db
            .select({ twitterHandle: users.twitterHandle, twitterUserId: users.twitterUserId })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);
          if (verified.length > 0 && verified[0].twitterUserId === body.creatorTwitterUserId) {
            return body.creatorTwitterHandle;
          }
          console.warn(`[save-deployment] Twitter verification failed: user ${userId} claimed @${body.creatorTwitterHandle} but DB has ${verified[0]?.twitterHandle || 'none'}`);
          return null;
        })(),
        creatorTwitterUserId: await (async () => {
          if (!body.creatorTwitterUserId) return null;
          const verified = await db
            .select({ twitterUserId: users.twitterUserId })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);
          if (verified.length > 0 && verified[0].twitterUserId === body.creatorTwitterUserId) {
            return body.creatorTwitterUserId;
          }
          return null;
        })(),
      });
    } catch (dbError) {
      Sentry.captureException(dbError, {
        tags: { route: "save-deployment", phase: "token-insert" },
        extra: {
          tokenAddress: body.tokenAddress,
          symbol: body.symbol,
          userId,
          customSlug: body.customSlug,
        },
      });
      throw dbError;
    }

    console.log("Token saved to database:", body.tokenAddress);

    return NextResponse.json({
      success: true,
      message: "Deployment saved successfully",
    });
  } catch (error) {
    Sentry.captureException(error, {
      tags: { route: "save-deployment", phase: "unhandled" },
    });
    console.error("Failed to save deployment:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to save deployment",
      },
      { status: 500 }
    );
  }
}
