import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens, users, referralCodes } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq, or } from "drizzle-orm";
import { CLANKER_CONTRACTS } from "@/lib/contracts/clankerContracts";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { verifyDeploymentOnChain } from "@/lib/auth/verifyOnChain";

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
    // ── Authentication: Verify Privy JWT ──────────────────────────────
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in and try again." },
        { status: 401 },
      );
    }

    // ── Social verification: at least one verified social account ─────
    const hasVerifiedTwitter = !!verifiedUser.linkedTwitter;
    const hasVerifiedFarcaster = !!verifiedUser.linkedFarcaster;

    if (!hasVerifiedTwitter && !hasVerifiedFarcaster) {
      return NextResponse.json(
        { error: "A verified social account (Twitter or Farcaster) is required to launch a token. Please connect your account via Privy first." },
        { status: 403 },
      );
    }

    const body: SaveDeploymentRequest = await request.json();

    // ── Override identity fields with verified data — never trust body ─
    body.userWalletAddress = verifiedUser.walletAddress;
    body.deployerAddress = verifiedUser.walletAddress;
    if (body.privyUser) {
      body.privyUser.id = verifiedUser.privyUserId;
      body.privyUser.walletAddress = verifiedUser.walletAddress;
      body.privyUser.privyDid = verifiedUser.privyUserId;
    } else {
      body.privyUser = {
        id: verifiedUser.privyUserId,
        walletAddress: verifiedUser.walletAddress,
        privyDid: verifiedUser.privyUserId,
      };
    }

    // Override social fields with Privy-verified data
    if (verifiedUser.linkedTwitter) {
      body.creatorTwitterHandle = verifiedUser.linkedTwitter.username;
      body.creatorTwitterUserId = verifiedUser.linkedTwitter.subject;
    } else {
      body.creatorTwitterHandle = null;
      body.creatorTwitterUserId = null;
    }
    if (verifiedUser.linkedFarcaster) {
      body.creatorFarcasterUsername = verifiedUser.linkedFarcaster.username;
      body.creatorFarcasterFid = verifiedUser.linkedFarcaster.fid;
    } else {
      body.creatorFarcasterUsername = null;
      body.creatorFarcasterFid = null;
    }

    // Set Sentry context so every error in this request includes token info
    Sentry.setContext("deployment", {
      tokenAddress: body.tokenAddress,
      symbol: body.symbol,
      name: body.name,
      wallet: body.userWalletAddress,
      txHash: body.txHash,
      tokenSource: body.tokenSource,
      customSlug: body.customSlug,
      verifiedUser: verifiedUser.privyUserId,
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

    // Validate blockNumber is a non-negative integer string before BigInt()
    if (body.blockNumber !== undefined && body.blockNumber !== null) {
      if (!/^\d+$/.test(String(body.blockNumber))) {
        return NextResponse.json(
          { error: "Invalid blockNumber format" },
          { status: 400 }
        );
      }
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
          // Check by wallet or privyDid (user might exist under a different ID)
          const existingByWallet = await db
            .select()
            .from(users)
            .where(
              or(
                eq(users.walletAddress, body.privyUser.walletAddress || body.userWalletAddress),
                eq(users.privyDid, body.privyUser.privyDid || body.privyUser.id),
              )
            )
            .limit(1);

          if (existingByWallet.length > 0) {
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

    // ── On-chain verification: read ALL contract data from the tx receipt ─
    const PLATFORM_WALLET = (process.env.NEXT_PUBLIC_ADMIN_WALLET || "0xc8A889577446153e28D42254B75238Ae31EC7D57").toLowerCase();
    const BUYBACK_WALLET = (process.env.NEXT_PUBLIC_BUYBACK_WALLET || "0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1").toLowerCase();

    const onChainData = await verifyDeploymentOnChain(
      body.txHash as `0x${string}`,
      verifiedUser.walletAddress,
    );

    if ("error" in onChainData) {
      console.warn(`[save-deployment] On-chain verification failed: ${onChainData.error}. User: ${verifiedUser.privyUserId}`);
      return NextResponse.json(
        { error: `On-chain verification failed: ${onChainData.error}` },
        { status: 403 },
      );
    }

    // Validate reward recipients include platform + buyback wallets
    if (onChainData.rewardRecipients.length > 0) {
      if (!onChainData.rewardRecipients.includes(PLATFORM_WALLET)) {
        console.warn(`[save-deployment] BLOCKED: on-chain reward recipients missing platform wallet. User: ${verifiedUser.privyUserId}`);
        return NextResponse.json(
          { error: "Invalid reward configuration — platform wallet is required on-chain." },
          { status: 403 },
        );
      }
      if (!onChainData.rewardRecipients.includes(BUYBACK_WALLET)) {
        console.warn(`[save-deployment] BLOCKED: on-chain reward recipients missing buyback wallet. User: ${verifiedUser.privyUserId}`);
        return NextResponse.json(
          { error: "Invalid reward configuration — buyback wallet is required on-chain." },
          { status: 403 },
        );
      }
    }

    // Use on-chain data for all contract-related fields — never trust body
    const verifiedTokenAddress = onChainData.tokenAddress;
    const verifiedTokenAdmin = onChainData.tokenAdmin;
    const verifiedName = onChainData.tokenName;
    const verifiedSymbol = onChainData.tokenSymbol;
    const verifiedImageUrl = onChainData.tokenImage;
    const verifiedPoolHook = onChainData.poolHook;
    const verifiedPoolId = onChainData.poolId;
    const verifiedPairedToken = onChainData.pairedToken;
    const verifiedLocker = onChainData.locker;
    const verifiedMevModule = onChainData.mevModule;
    const verifiedRewardRecipients = onChainData.rewardRecipients.map((r, i) => ({
      recipient: r,
      admin: r, // admin is the same as recipient from on-chain data
      bps: onChainData.rewardBps[i] || 0,
    }));

    console.log(`[save-deployment] On-chain verified: token=${verifiedTokenAddress}, admin=${verifiedTokenAdmin}, deployer=${onChainData.msgSender}`);

    // ── Verify referral code server-side ──────────────────────────────
    let verifiedReferralCode: string | null = null;
    let verifiedReferrerWallet: string | null = null;

    if (body.referralCode) {
      const referral = await db
        .select({ code: referralCodes.code, walletAddress: referralCodes.walletAddress })
        .from(referralCodes)
        .where(eq(referralCodes.code, body.referralCode))
        .limit(1);

      if (referral.length > 0) {
        verifiedReferralCode = referral[0].code;
        verifiedReferrerWallet = referral[0].walletAddress;
        console.log(`[save-deployment] Referral verified: code=${verifiedReferralCode}, wallet=${verifiedReferrerWallet}`);
      } else {
        console.warn(`[save-deployment] Invalid referral code: ${body.referralCode}. Ignoring.`);
      }
    }

    // Save deployed token with on-chain verified data
    try {
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,

        // Core token info — FROM ON-CHAIN VERIFICATION
        tokenAddress: verifiedTokenAddress,
        name: verifiedName,
        symbol: verifiedSymbol,
        decimals: 18,
        totalSupply: "100000000000000000000000000000",
        blockNumber: body.blockNumber ? BigInt(body.blockNumber) : null,

        // Deployment info — FROM ON-CHAIN + VERIFIED WALLET
        txHash: body.txHash,
        deployerAddress: verifiedUser.walletAddress,
        tokenAdmin: verifiedTokenAdmin,
        originalAdmin: verifiedTokenAdmin,

        // Metadata — image from on-chain, description from body (non-critical display data)
        imageUrl: verifiedImageUrl || body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: body.socialMediaUrls || null,

        // Pool & contract info — ALL FROM ON-CHAIN
        pairedToken: verifiedPairedToken,
        poolId: verifiedPoolId || null,
        poolHook: verifiedPoolHook,
        locker: verifiedLocker,

        // Fee configuration — type inferred from on-chain hook, config from body (informational)
        feeType: body.feeType || "dynamic",
        feeConfig: body.feeConfig || null,
        rewardRecipients: verifiedRewardRecipients.length > 0 ? verifiedRewardRecipients : body.rewardRecipients || null,

        // MEV protection — FROM ON-CHAIN
        mevModule: verifiedMevModule || null,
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
        referralCode: verifiedReferralCode,
        referrerWallet: verifiedReferrerWallet,

        // Creator social accounts
        creatorFarcasterFid: body.creatorFarcasterFid || null,
        creatorFarcasterUsername: body.creatorFarcasterUsername || null,
        creatorTwitterHandle: body.creatorTwitterHandle || null,
        creatorTwitterUserId: body.creatorTwitterUserId || null,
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
      { error: "Failed to save deployment" },
      { status: 500 }
    );
  }
}
