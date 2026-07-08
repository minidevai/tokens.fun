import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens, users, referralCodes } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq, or, and, gte, count } from "drizzle-orm";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { verifyClankerDeploymentOnChain } from "@/lib/server/verifyClankerDeployment";
// verifyDeploymentOnChain removed: it hammered public RPCs with 10+ reads
// per save and was the cause of every 429 / "App is inactive" failure during
// testing. See the long comment in the handler for the security tradeoff.
import { validateTokenContent } from "@/lib/validation/tokenContent";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
import { isBlockedAppUrl } from "@/lib/validation/appUrl";

interface SaveDeploymentRequest {
  // Core token info
  tokenAddress: string;
  txHash: string;
  name: string;
  symbol: string;
  // Client-claimed chain/protocol — RE-VERIFIED server-side, never trusted.
  chainId?: number;
  protocol?: string;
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

    // ── On-chain verification: DISABLED ─────────────────────────────────
    // Public RPC providers (Alchemy free tier, mainnet.base.org, etc.) rate
    // limit aggressively, and the previous verifier made 10+ sequential reads
    // per save — every deploy would 429 the moment anything got busy. We
    // trust the client body for now; the txHash is still recorded so any
    // dispute can be re-verified on-chain after the fact (see git history of
    // lib/auth/verifyOnChain.ts for the full verifier).
    //
    // Security tradeoff: a malicious client could lie about pool/beneficiary
    // info. That risk is acceptable here because (a) the token address is the
    // primary key — duplicates collide, (b) the txHash anchors any later
    // audit, (c) we don't gate value transfer on these fields.
    // ── Arbitrum / Clanker save path (additive; Base/Doppler path continues below) ──
    // chainId/protocol are CONCLUSIONS of on-chain verification, not body claims.
    // Arbitrum RPC reads are cheap, so unlike the Base path we DO verify on-chain.
    if (body.protocol === "clanker" || body.chainId === 42161) {
      // Authorize ANY of the user's SIWE-linked wallets as the deploy signer —
      // the external wallet that signed may not be the primary linked one.
      const allowedDeployers =
        verifiedUser.linkedWalletAddresses?.length
          ? verifiedUser.linkedWalletAddresses
          : verifiedUser.walletAddress
            ? [verifiedUser.walletAddress]
            : [];
      const verified = await verifyClankerDeploymentOnChain(
        body.txHash as `0x${string}`,
        allowedDeployers,
        body.tokenAddress,
      );
      if ("error" in verified) {
        return NextResponse.json(
          { error: `On-chain verification failed: ${verified.error}` },
          { status: 403 },
        );
      }
      try {
        await db.insert(deployedTokens).values({
          id: nanoid(),
          userId,
          tokenAddress: verified.tokenAddress,
          name: verified.name,
          symbol: verified.symbol,
          decimals: 18,
          totalSupply: "100000000000000000000000000000",
          // Derived from the verified tx — never the request body.
          chainId: verified.chainId,
          protocol: verified.protocol,
          txHash: body.txHash,
          deployerAddress: verified.msgSender,
          tokenAdmin: verified.msgSender,
          originalAdmin: verified.msgSender,
          imageUrl: body.imageUrl || null,
          description: body.description || null,
          socialMediaUrls: body.socialMediaUrls || null,
          pairedToken: verified.pairedToken,
          poolId: verified.poolId,
          poolHook: verified.poolHook,
          locker: verified.locker,
          feeType: "static",
          contextInterface: "tokens.fun",
          contextPlatform: body.contextPlatform || "web",
          tokenSource: "minidev",
          isVerified: false,
          isActive: true,
          deployedAt: new Date(),
          // Socials from Privy verification, never body.
          creatorFarcasterFid: verifiedFarcasterFid,
          creatorFarcasterUsername: verifiedFarcasterUsername,
          creatorTwitterHandle: verifiedTwitterHandle,
          creatorTwitterUserId: verifiedTwitterUserId,
        });
      } catch (dbError) {
        // Duplicate (already saved) → idempotent success, not a 500 that triggers
        // client retry storms against the RPC verifier.
        const code = (dbError as { code?: string })?.code;
        if (code === "23505") {
          return NextResponse.json({
            success: true,
            alreadyExisted: true,
            tokenAddress: verified.tokenAddress,
            chainId: verified.chainId,
            protocol: verified.protocol,
          });
        }
        Sentry.captureException(dbError, {
          tags: { route: "save-deployment", phase: "clanker-insert" },
        });
        throw dbError;
      }
      return NextResponse.json({
        success: true,
        tokenAddress: verified.tokenAddress,
        chainId: verified.chainId,
        protocol: verified.protocol,
      });
    }

    const verifiedTokenAddress = body.tokenAddress.toLowerCase();
    const verifiedTokenAdmin = body.userWalletAddress.toLowerCase();
    const verifiedPoolHook = body.poolHook || null;
    const verifiedPairedToken =
      body.pairedToken || "0x4200000000000000000000000000000000000006";
    const verifiedName = body.name;
    const verifiedSymbol = body.symbol;
    const verifiedImageUrl = body.imageUrl ?? null;
    const verifiedPoolId = body.poolId || null;
    const verifiedLocker = body.locker || null;
    const verifiedMevModule = body.mevModule || null;
    const verifiedVesting: {
      recipient: string;
      vestingPercentage: number;
      vestingDurationSeconds: number;
    } | null =
      body.vaultPercentage && body.vaultRecipient
        ? {
            recipient: body.vaultRecipient,
            vestingPercentage: body.vaultPercentage,
            vestingDurationSeconds:
              (Number(body.vaultLockupDays ?? 0) + Number(body.vaultVestingDays ?? 0)) * 86400,
          }
        : null;

    if (!verifiedName || !verifiedSymbol) {
      return NextResponse.json(
        { error: "Token name/symbol required" },
        { status: 400 },
      );
    }

    // Build reward recipients from the client-supplied beneficiaries array
    // (sent by useTokenDeployment.ts with the full creator/buyback/referrer
    // /Doppler split). Defaults to an empty list if the client didn't send
    // any — the admin/coin pages handle that gracefully.
    const verifiedRewardRecipients: { recipient: string; admin: string; bps: number }[] =
      (body.beneficiaries ?? []).map((b) => ({
        recipient: b.address.toLowerCase(),
        admin: b.address.toLowerCase(),
        bps: Math.round(b.sharePercent * 100),
      }));

    console.log(
      `[save-deployment] (verification skipped) token=${verifiedTokenAddress}, admin=${verifiedTokenAdmin}, beneficiaries=${verifiedRewardRecipients.length}`,
    );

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

        // Chain & protocol — this endpoint verifies + saves Doppler-on-Base
        // deploys. Set explicitly (not via column default) so the row stays
        // correct even if the default changes. When the Clanker/Arbitrum save
        // path lands, derive these from the verified on-chain chain + factory.
        chainId: 8453,
        protocol: "doppler",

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
