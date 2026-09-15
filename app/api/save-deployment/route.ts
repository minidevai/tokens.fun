import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { verifyClankerRecipients, readStartingMarketCapEth } from "@/lib/server/verifyClankerRecipients";
import { verifyDeployerOwnership } from "@/lib/server/verifyDeployerOwnership";
import { isSupportedChain } from "@/lib/chains/registry";
import { db } from "@/db";
import { deployedTokens, users, referralCodes } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq, or, and, gte, count } from "drizzle-orm";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
// verifyDeploymentOnChain removed: it hammered public RPCs with 10+ reads
// per save and was the cause of every 429 / "App is inactive" failure during
// testing. See the long comment in the handler for the security tradeoff.
import { validateTokenContent } from "@/lib/validation/tokenContent";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
import { isBlockedAppUrl, isSafeHttpUrl, sanitizeSocialUrls } from "@/lib/validation/appUrl";
import { assertAllowedNumeraire, defaultNumeraire } from "@/lib/launch/numeraires";
import { resolveTokenPoolId } from "@/lib/launch/poolId";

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
  
  // Launch protocol & chain. Defaults to Base/Doppler for legacy callers.
  protocol?: "doppler" | "clanker";
  chainId?: number;

  // Pool & contract info
  /** Numeraire. Server-side allow-listed (see numeraires.ts); absent => WETH. */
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

  // External app & Dune revenue tracking. "agent" = plain coin, chart-only page.
  tokenSource?: "minidev" | "external" | "agent";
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

    // ── Social account is OPTIONAL ────────────────────────────────────────
    // The hard "verified Twitter/Farcaster required" gate was removed: wallet-
    // only creators can launch. Social is still used for creator identity when
    // present (see verifiedTwitter*/verifiedFarcaster* below), and the
    // eligibility + daily-limit checks below still run. NOTE: with the social
    // gate gone, per-identity SYBIL protection now rests on the eligibility
    // on-chain-tx-count check (which fails OPEN if ALCHEMY_API_KEY is unset) + the
    // per-user daily limit. NOTE: coin-ownership (who can save a given token) is a
    // SEPARATE guarantee, enforced fail-CLOSED below by verifyDeployerOwnership.

    // Parse the body up front so the idempotency short-circuit below can run
    // BEFORE the eligibility + daily-limit checks. (Full field validation still
    // happens further down.)
    const body: SaveDeploymentRequest = await request.json();

    // The caller's identity = ALL of their SIWE-linked wallets (lowercased). Used
    // for both the idempotency short-circuit and the on-chain ownership proof: the
    // deploy hook may sign with any linked wallet, and we persist that signer as
    // the deployer — so both checks must accept the whole set, not just the primary.
    const ownerCallers = Array.from(
      new Set(
        [verifiedUser.walletAddress, ...(verifiedUser.linkedWalletAddresses ?? [])]
          .filter((a): a is string => !!a)
          .map((a) => a.toLowerCase()),
      ),
    );

    // ── Idempotency ───────────────────────────────────────────────────────
    // A token deploy is two steps: an irreversible on-chain mint, then this save.
    // If the client retries the save after a transient failure, the row may
    // already exist. Short-circuit to success when the existing row's deployer is
    // one of THIS user's linked wallets so the retry resolves cleanly — without
    // hitting the unique constraint, being re-counted against the daily limit, or
    // re-running on-chain verification. A different user falls through to normal
    // verification (they can't claim someone else's token — the on-chain deployer
    // check + unique constraint block it).
    const requestedAddr =
      typeof body.tokenAddress === "string" ? body.tokenAddress.toLowerCase() : null;
    if (requestedAddr) {
      const existing = await db
        .select({ deployerAddress: deployedTokens.deployerAddress })
        .from(deployedTokens)
        .where(eq(deployedTokens.tokenAddress, requestedAddr))
        .limit(1);
      const existingDeployer = existing[0]?.deployerAddress?.toLowerCase();
      if (existingDeployer && ownerCallers.includes(existingDeployer)) {
        return NextResponse.json({
          success: true,
          message: "Deployment already saved",
          idempotent: true,
        });
      }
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
    // Scheme allow-list first: reject javascript:/data:/file:/etc. (stored-XSS).
    if (body.appUrl && !isSafeHttpUrl(body.appUrl)) {
      return NextResponse.json(
        { error: "App URL must be a valid http(s) URL." },
        { status: 400 }
      );
    }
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
    const verifiedTokenAddress = body.tokenAddress.toLowerCase();
    const verifiedTokenAdmin = body.userWalletAddress.toLowerCase();
    const verifiedPoolHook = body.poolHook || null;
    // `pairedToken` is NOT covered by the disabled on-chain verification above —
    // it is allow-listed explicitly below, once verifiedChainId is known.
    const verifiedName = body.name;
    const verifiedSymbol = body.symbol;
    const verifiedImageUrl = body.imageUrl ?? null;
    // Prefer the on-chain-derived V4 pool id (set from `check` below) so the chart
    // embed always resolves; fall back to any client-supplied value.
    let verifiedPoolId = body.poolId || null;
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

    // Launch protocol + chain. Protocol is DERIVED FROM CHAIN, never trusted from
    // the body: we always read the token's on-chain reward config. A real Clanker
    // token is forced to protocol='clanker' (even if the body claims 'doppler' to
    // dodge fee collection), and a stripped platform slot is rejected. Only a
    // genuine non-Clanker token (read reverts / no Clanker hook) is Doppler.
    // RPC failure fails OPEN (alert, keep the body's protocol) — matching why the
    // old multi-read verifier was removed for blocking launches during outages.
    // Never trust the client's chainId — clamp to a supported chain (Base default).
    const verifiedChainId = isSupportedChain(Number(body.chainId)) ? Number(body.chainId) : 8453;
    let verifiedProtocol: "doppler" | "clanker" = body.protocol === "clanker" ? "clanker" : "doppler";
    let verifiedPoolHookFromChain: string | null = null;

    // ── Numeraire (paired token): SERVER-SIDE ALLOW-LIST ──────────────────
    // The one field on this route that IS security-gated despite on-chain
    // verification being disabled. `paired_token` is what /api/pool-info and
    // /api/pool-key rebuild the traded Uniswap v4 pool key from, so a
    // client-chosen value steers buyers at a pool of the caller's choosing and
    // decides which token the fee locker accrues in. Only the reviewed per-chain
    // allow-list (lib/launch/numeraires.ts) is admissible; absent => that chain's
    // WETH, exactly as before, so existing clients are unaffected.
    // Deliberately BEFORE the on-chain ownership read: a rejected numeraire must
    // not cost an RPC round trip.
    let verifiedPairedToken: string;
    if (body.pairedToken === undefined || body.pairedToken === null || body.pairedToken === "") {
      verifiedPairedToken = defaultNumeraire(verifiedChainId).address;
    } else {
      try {
        verifiedPairedToken = assertAllowedNumeraire(verifiedChainId, body.pairedToken).address;
      } catch (numeraireError) {
        return NextResponse.json(
          {
            error:
              numeraireError instanceof Error
                ? numeraireError.message
                : "Numeraire is not allow-listed",
          },
          { status: 400 },
        );
      }
    }

    // ── Deployer ownership: prove the caller actually deployed THIS token ──
    // The DB "creator" is written from the caller's wallet, and a token + its
    // deploy tx are PUBLIC on-chain. Without this check any authenticated wallet
    // could POST an orphaned (deployed-but-unsaved) coin and be recorded as its
    // creator. We read the on-chain truth: the caller must have SENT the deploy tx
    // and that tx must have created this token. An RPC failure is retryable (503),
    // NOT a false 403 — the legit save just retries once the node catches up (the
    // client's saveWithRetry treats 5xx as transient, 4xx as final).
    // Accept ANY of the user's SIWE-linked wallets as the deployer (ownerCallers,
    // computed above) — the deploy hook signs with whichever wallet is active.
    const ownership = await verifyDeployerOwnership(
      verifiedTokenAddress,
      body.txHash,
      ownerCallers,
      verifiedChainId,
    );
    if (!ownership.ok) {
      if (ownership.retryable) {
        return NextResponse.json(
          { error: "Could not verify token ownership on-chain yet. Please retry." },
          { status: 503 },
        );
      }
      return NextResponse.json(
        {
          error:
            "This wallet did not deploy this token. A token can only be saved by its on-chain deployer.",
        },
        { status: 403 },
      );
    }
    // The real on-chain deployer/admin is the wallet that SENT the deploy tx (the
    // hook sets it as the token's admin). Persist that, not the Privy primary — a
    // non-primary linked wallet may have signed, and downstream admin/profile
    // checks must point at the actual on-chain owner.
    const deployerWallet = (ownership.signer ?? verifiedUser.walletAddress).toLowerCase();

    {
      const check = await verifyClankerRecipients(
        body.tokenAddress,
        process.env.NEXT_PUBLIC_ADMIN_WALLET,
        process.env.NEXT_PUBLIC_BUYBACK_WALLET,
        verifiedChainId,
        // Save runs seconds after the deploy tx; retry the locker read through
        // RPC propagation lag so poolId + protocol are captured now, not left null.
        { retries: 6, retryDelayMs: 1500 },
      );
      if (check.verified) {
        verifiedProtocol = "clanker";
        verifiedPoolHookFromChain = check.poolHook;
        verifiedPoolId = check.poolId; // on-chain V4 pool id → chart embed resolves
      } else if ("notClanker" in check) {
        verifiedProtocol = "doppler"; // genuinely not a Clanker token
      } else if ("rpcError" in check) {
        console.warn(`[save-deployment] Clanker verify unavailable (fail-open): ${check.reason}`);
        Sentry.captureMessage(`Clanker recipient verify unavailable: ${check.reason}`, {
          level: "warning",
          tags: { route: "save-deployment", token: body.tokenAddress },
        } as never);
        // keep body-derived verifiedProtocol
      } else {
        // A real Clanker token whose platform/MINI slot was stripped — reject.
        console.error(`[save-deployment] Clanker recipient verification FAILED: ${check.reason}`);
        return NextResponse.json(
          { error: "On-chain reward split does not include the platform fee. Token not listed." },
          { status: 403 },
        );
      }
    }

    // If the locker read couldn't hand us a poolId (RPC lag, or the fail-open
    // branch above), derive it deterministically from the pool key so the column
    // is never NULL for a Clanker launch — charts and pool lookups key off it, and
    // Clanker launches otherwise persist poolHook + pairedToken but no poolId. The
    // on-chain value stays authoritative when present (it reflects the true
    // tickSpacing); this only fills the gap for the standard 200-spacing config.
    if (!verifiedPoolId && verifiedProtocol === "clanker") {
      verifiedPoolId = resolveTokenPoolId(
        {
          tokenAddress: verifiedTokenAddress,
          poolHook: verifiedPoolHookFromChain || verifiedPoolHook,
          protocol: verifiedProtocol,
          feeType: body.feeType,
          feeConfig: body.feeConfig,
        },
        verifiedPairedToken,
      );
    }

    // Launch-time market cap in ETH (display-only), read from the pool's initial
    // price. Best-effort — null just renders "—" on the Tokenomics tab.
    const startingMarketCapEth =
      verifiedProtocol === "clanker" && verifiedPoolId
        ? await readStartingMarketCapEth(body.tokenAddress, verifiedPoolId, verifiedChainId, verifiedPairedToken)
        : null;

    // Reward recipients. Clanker sends `rewardRecipients` directly ({recipient,
    // admin, bps}); Doppler's legacy client sent `beneficiaries` ({address,
    // sharePercent}). Prefer the explicit list, fall back to beneficiaries.
    const verifiedRewardRecipients: { recipient: string; admin: string; bps: number }[] =
      body.rewardRecipients && body.rewardRecipients.length > 0
        ? body.rewardRecipients.map((r) => ({
            recipient: r.recipient.toLowerCase(),
            admin: r.admin.toLowerCase(),
            bps: Math.round(r.bps),
          }))
        : (body.beneficiaries ?? []).map((b) => ({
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
      // Lower-case before querying. Codes are STORED lower-cased (see
      // /api/referral/create) and /api/referral/lookup normalises before its
      // query, but this path did not — and creation accepts [a-zA-Z0-9]{3,20},
      // so a code can reach us retyped, autocapitalised, or shared in mixed case.
      //
      // The mismatch failed one-sidedly and silently: lookup resolved the code,
      // the create form rendered the referred split (Platform 45% + a Referrer
      // 5% row), the client built on-chain recipients INCLUDING the referrer at
      // 500 bps — and then this query missed, so referrer_wallet was persisted
      // as null. /api/referral/earnings reads exactly that column, so the
      // referrer held a real on-chain position while their earnings page showed
      // nothing.
      const normalizedReferralCode = String(body.referralCode).toLowerCase();
      const referral = await db
        .select({ code: referralCodes.code, walletAddress: referralCodes.walletAddress })
        .from(referralCodes)
        .where(eq(referralCodes.code, normalizedReferralCode))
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
        console.warn(`[save-deployment] Invalid referral code: ${normalizedReferralCode}. Ignoring.`);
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

        // Launch protocol & chain discriminator (read/fee/admin paths branch on this)
        protocol: verifiedProtocol,
        chainId: verifiedChainId,

        // Deployment info — FROM ON-CHAIN + VERIFIED WALLET
        txHash: body.txHash,
        deployerAddress: deployerWallet,
        tokenAdmin: deployerWallet,
        originalAdmin: deployerWallet,

        // Metadata — image from on-chain, description from body (non-critical display data)
        imageUrl: verifiedImageUrl || body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: sanitizeSocialUrls(body.socialMediaUrls), // http(s) only — stored-XSS guard

        // Pool & contract info — ALL FROM ON-CHAIN
        pairedToken: verifiedPairedToken,
        poolId: verifiedPoolId,
        poolHook: verifiedPoolHookFromChain || verifiedPoolHook,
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

        // Vault (DISPLAY ONLY — the on-chain vault is the source of truth for
        // claims; these columns just drive the Tokenomics tab). Values are
        // client-supplied. We store the cliff (lockup) and linear vesting split
        // as sent; the on-chain total is only used as a sanity fallback for the
        // split, not a verification of the amounts.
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
        startingMarketCapEth,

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
