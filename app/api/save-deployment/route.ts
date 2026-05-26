import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens, users, referralCodes } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq, or, and, gte, count } from "drizzle-orm";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { verifyDeploymentOnChain } from "@/lib/auth/verifyOnChain";
import { validateTokenContent } from "@/lib/validation/tokenContent";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
import { isBlockedAppUrl } from "@/lib/validation/appUrl";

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
  beneficiaries?: { address: string; sharePercent: number }[];
  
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
  vaultRecipient?: string;
  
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

  // Per-token buyback (Turnkey wallet provisioned via earnkit at create time)
  buybackWalletAddress?: string | null;
  buybackConfigId?: string | null;
  buybackPercent?: number | null;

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

    // ── Creator eligibility check ─────────────────────────────────────────
    const eligibility = await checkCreatorEligibility({
      twitter: verifiedUser.linkedTwitter
        ? { subject: verifiedUser.linkedTwitter.subject }
        : undefined,
      farcaster: verifiedUser.linkedFarcaster
        ? { fid: verifiedUser.linkedFarcaster.fid }
        : undefined,
      walletAddress: verifiedUser.walletAddress ?? undefined,
    });
    if (!eligibility.eligible) {
      const details = Object.entries(eligibility.checks)
        .filter(([, c]) => !c.passed && c.reason)
        .map(([platform, c]) => `${platform}: ${c.reason}`);
      return NextResponse.json(
        { error: "Creator eligibility check failed", details },
        { status: 403 }
      );
    }

    // ── Daily token limit (cumulative across xbot + website) ─────────────
    // Look up the canonical userId by wallet — xbot may have created the user
    // with a different ID (api_external_XXX) before Privy auth existed.
    // Counting by wallet-resolved userId ensures both sources count together.
    const maxPerDay = parseInt(process.env.MAX_TOKENS_PER_USER_PER_DAY ?? "2", 10);
    const userByWallet = verifiedUser.walletAddress
      ? await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.walletAddress, verifiedUser.walletAddress.toLowerCase()))
          .limit(1)
      : [];
    const canonicalUserId = userByWallet[0]?.id ?? verifiedUser.privyUserId;
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const todayRows = await db
      .select({ total: count() })
      .from(deployedTokens)
      .where(
        and(
          eq(deployedTokens.userId, canonicalUserId),
          gte(deployedTokens.createdAt, startOfDay)
        )
      );
    const todayCount = todayRows[0]?.total ?? 0;
    if (todayCount >= maxPerDay) {
      return NextResponse.json(
        { error: `Daily token limit reached (${maxPerDay}/day). Try again tomorrow.` },
        { status: 429 }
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

    // Social accounts — ALWAYS from Privy, never from body
    const verifiedTwitterHandle = verifiedUser.linkedTwitter?.username ?? null;
    const verifiedTwitterUserId = verifiedUser.linkedTwitter?.subject ?? null;
    const verifiedFarcasterUsername = verifiedUser.linkedFarcaster?.username ?? null;
    const verifiedFarcasterFid = verifiedUser.linkedFarcaster?.fid ?? null;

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

    // ── App URL validation ────────────────────────────────────────────────
    if (body.appUrl && isBlockedAppUrl(body.appUrl)) {
      return NextResponse.json(
        { error: "App URL must be a real app or website — social media and messaging links are not allowed." },
        { status: 400 }
      );
    }

    // ── Token content validation ──────────────────────────────────────────
    const contentResult = validateTokenContent({
      name: body.name,
      symbol: body.symbol,
      description: body.description ?? undefined,
    });
    if (!contentResult.valid) {
      return NextResponse.json(
        { error: "Token validation failed", details: contentResult.errors },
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
                walletAddress: (body.privyUser.walletAddress || body.userWalletAddress)?.toLowerCase(),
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
          .where(eq(users.walletAddress, body.userWalletAddress?.toLowerCase()))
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
              walletAddress: body.userWalletAddress?.toLowerCase(),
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
    const PLATFORM_WALLET = (process.env.ADMIN_WALLET_ADDRESS || process.env.NEXT_PUBLIC_ADMIN_WALLET || "").toLowerCase();
    if (!PLATFORM_WALLET) {
      return NextResponse.json({ error: "Platform wallet not configured" }, { status: 503 });
    }
    const BUYBACK_WALLET = (process.env.NEXT_PUBLIC_BUYBACK_WALLET || "0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1").toLowerCase();

    // Collect all addresses that need on-chain share/vesting verification:
    // creator wallet (may differ from deployer), referrer, vault recipient
    const addressesToVerify: string[] = [];
    if (body.userWalletAddress) addressesToVerify.push(body.userWalletAddress);
    if (body.referrerWallet) addressesToVerify.push(body.referrerWallet);
    if (body.vaultRecipient) addressesToVerify.push(body.vaultRecipient);

    const onChainData = await verifyDeploymentOnChain(
      body.txHash as `0x${string}`,
      verifiedUser.walletAddress,
      addressesToVerify,
    );

    if ("error" in onChainData) {
      console.warn(`[save-deployment] On-chain verification failed: ${onChainData.error}. User: ${verifiedUser.privyUserId}`);
      return NextResponse.json(
        { error: `On-chain verification failed: ${onChainData.error}` },
        { status: 403 },
      );
    }

    // On-chain verification proves: tx happened, token address is real, deployer matches.
    // Doppler's Airlock Create event only emits: asset, numeraire, initializer, poolOrHook.
    // Name/symbol/poolId/rewardRecipients are NOT in the event — accept from body.
    // The on-chain tokenAddress is the trust anchor.
    const verifiedTokenAddress = onChainData.tokenAddress;
    const verifiedTokenAdmin = onChainData.tokenAdmin;
    const verifiedPoolHook = onChainData.poolHook;
    const verifiedPairedToken = onChainData.pairedToken;

    // All from on-chain — name/symbol read from DERC20 contract, poolId computed from pool key
    const verifiedName = onChainData.tokenName;
    const verifiedSymbol = onChainData.tokenSymbol;
    const verifiedImageUrl = onChainData.tokenImage || body.imageUrl; // image is IPFS URI, not in events
    const verifiedPoolId = onChainData.poolId;
    const verifiedLocker = onChainData.locker || null;
    const verifiedMevModule = onChainData.mevModule || null;
    const verifiedVesting = onChainData.vesting;

    if (!verifiedName || !verifiedSymbol) {
      return NextResponse.json(
        { error: "Could not verify token name/symbol on-chain" },
        { status: 403 },
      );
    }
    if (!verifiedPoolId) {
      return NextResponse.json(
        { error: "Could not verify pool on-chain. The pool may not be initialized." },
        { status: 403 },
      );
    }

    // CRITICAL: Verify the buybackDst (treasury) is our platform wallet
    // Reject if we can't read it OR if it doesn't match — never silently pass
    if (!onChainData.buybackDst) {
      console.warn(`[save-deployment] BLOCKED: could not verify buybackDst on-chain. User: ${verifiedUser.privyUserId}`);
      return NextResponse.json(
        { error: "Could not verify treasury address on-chain." },
        { status: 403 },
      );
    }
    if (onChainData.buybackDst !== PLATFORM_WALLET) {
      console.warn(`[save-deployment] BLOCKED: buybackDst ${onChainData.buybackDst} does not match platform wallet ${PLATFORM_WALLET}. User: ${verifiedUser.privyUserId}`);
      return NextResponse.json(
        { error: "Invalid treasury configuration — token not deployed with correct platform wallet." },
        { status: 403 },
      );
    }

    // Build reward recipients from on-chain beneficiary data
    // The on-chain verification already read shares for known addresses (deployer, Doppler protocol)
    // Also verify any additional addresses the client claims (buyback, referrer)
    const verifiedRewardRecipients: { recipient: string; admin: string; bps: number }[] = [];

    // Add on-chain verified beneficiaries
    for (const b of onChainData.beneficiaries) {
      verifiedRewardRecipients.push({
        recipient: b.address,
        admin: b.address,
        bps: Math.round(b.sharePercent * 100),
      });
    }

    // Only store on-chain verified beneficiaries — never trust client body
    // The on-chain beneficiaries list comes from getShares() calls in verifyOnChain

    console.log(`[save-deployment] On-chain verified: token=${verifiedTokenAddress}, admin=${verifiedTokenAdmin}, deployer=${onChainData.msgSender}`);
    console.log(`[save-deployment] Beneficiaries: ${verifiedRewardRecipients.length} (${onChainData.beneficiaries.length} on-chain, buybackDst: ${onChainData.buybackDst || "none"})`);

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
        // Block self-referral
        if (referral[0].walletAddress.toLowerCase() === verifiedUser.walletAddress?.toLowerCase()) {
          console.warn(`[save-deployment] Self-referral blocked. User: ${verifiedUser.privyUserId}`);
        } else {
          verifiedReferralCode = referral[0].code;
          verifiedReferrerWallet = referral[0].walletAddress;
          console.log(`[save-deployment] Referral verified: code=${verifiedReferralCode}, wallet=${verifiedReferrerWallet}`);
        }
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
        poolId: verifiedPoolId,
        poolHook: verifiedPoolHook,
        locker: verifiedLocker,

        // Fee configuration — type inferred from on-chain hook, config from body (informational)
        feeType: body.feeType || "dynamic",
        feeConfig: body.feeConfig || null,
        rewardRecipients: verifiedRewardRecipients,

        // MEV protection — FROM ON-CHAIN
        mevModule: verifiedMevModule || null,
        mevProtectionType: body.mevProtectionType || "timeDelay",

        // Extensions
        extensions: body.extensions || null,
        extensionsSupply: body.extensionsSupply || null,

        // Vault — percentage & recipient from on-chain, durations cross-checked
        // On-chain vestingDuration = cliff + linear vesting (total).
        // We store cliff (lockup) and linear vesting separately for display.
        // Verify: body lockup + vesting must equal on-chain total. If mismatch, use on-chain total as lockup.
        vaultAddress: verifiedVesting?.recipient || null,
        vaultPercentage: verifiedVesting ? Math.round(verifiedVesting.vestingPercentage) : null,
        vaultLockupSeconds: (() => {
          if (!verifiedVesting) return null;
          const bodyLockupSec = body.vaultLockupDays ? Number(body.vaultLockupDays) * 86400 : 0;
          const bodyVestingSec = body.vaultVestingDays ? Number(body.vaultVestingDays) * 86400 : 0;
          const bodyTotal = bodyLockupSec + bodyVestingSec;
          // If body total matches on-chain, trust the split; otherwise store on-chain total as lockup
          if (bodyTotal === verifiedVesting.vestingDurationSeconds) return bodyLockupSec;
          return verifiedVesting.vestingDurationSeconds;
        })(),
        vaultVestingSeconds: (() => {
          if (!verifiedVesting) return null;
          const bodyLockupSec = body.vaultLockupDays ? Number(body.vaultLockupDays) * 86400 : 0;
          const bodyVestingSec = body.vaultVestingDays ? Number(body.vaultVestingDays) * 86400 : 0;
          const bodyTotal = bodyLockupSec + bodyVestingSec;
          // Only store vesting separately if body total matches on-chain
          if (bodyTotal === verifiedVesting.vestingDurationSeconds) return bodyVestingSec || null;
          return null;
        })(),

        // Dev buy
        devBuyEthAmount: body.devBuyEthAmount || null,
        devBuyRecipient: body.devBuyRecipient || null,

        // Context & tracking
        contextInterface: body.contextInterface || (() => {
          const ua = request.headers.get('user-agent') ?? '';
          return /mobile|android|iphone|ipad|ipod/i.test(ua) ? 'mobile' : 'desktop';
        })(),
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

        // Per-token buyback (Turnkey wallet provisioned at deploy time)
        buybackWalletAddress: body.buybackWalletAddress
          ? body.buybackWalletAddress.toLowerCase()
          : null,
        buybackConfigId: body.buybackConfigId || null,
        buybackPercent:
          typeof body.buybackPercent === "number" ? body.buybackPercent : null,

        // Creator social accounts — from Privy verification, never body
        creatorFarcasterFid: verifiedFarcasterFid,
        creatorFarcasterUsername: verifiedFarcasterUsername,
        creatorTwitterHandle: verifiedTwitterHandle,
        creatorTwitterUserId: verifiedTwitterUserId,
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
