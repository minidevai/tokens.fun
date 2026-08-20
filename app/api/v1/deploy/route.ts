import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { FEE_CONFIGS } from "clanker-sdk";
import { buildClankerRewardRecipients } from "@/lib/launch/clankerRewards";
import { buildClankerConfig } from "@/lib/launch/clankerConfig";
import { deployClankerToken } from "@/lib/launch/clankerDeploy";
import { CLANKER_BASE } from "@/lib/launch/clankerFees";
import { assertAllowedNumeraire, defaultNumeraire, type Numeraire } from "@/lib/launch/numeraires";
import { priceNumeraireChecked } from "@/lib/launch/numerairePrice";
import { readClankerPoolId, readStartingMarketCapEth } from "@/lib/server/verifyClankerRecipients";
import { sanitizeSocialUrls } from "@/lib/validation/appUrl";
import { getVerifiedSocialsByWallet } from "@/lib/auth/verifyPrivyToken";
import {
  createWalletClient,
  createPublicClient,
  fallback,
  http,
  isAddress,
  type Hex,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq, and, gte, count, sql } from "drizzle-orm";
import {
  checkRateLimit,
  getClientIp,
  createRateLimitHeaders,
  type RateLimitConfig,
} from "@/lib/rateLimit";

/**
 * Public Token Deployment API (Doppler Protocol)
 *
 * Deploys tokens via Doppler Multicurve on Base.
 * Uses a gas wallet to pay for deployment gas fees.
 * Fee distribution via StreamableFeesLockerV2 (per-beneficiary self-service updates).
 *
 * Required fields:
 * - name: Token name (string)
 * - symbol: Token symbol/ticker (string)
 * - creatorWallet: Creator's wallet address that receives 40% of fees (string, 0x...)
 * - tokenURI: IPFS URI for token metadata (string, ipfs://...)
 *
 * Optional fields:
 * - description: Token description (string)
 * - imageUrl: URL to token image for display (string)
 * - website, twitter, telegram, farcaster: Social URLs (string)
 */

// Wallet configuration
const ADMIN_WALLET = process.env.ADMIN_WALLET_ADDRESS as Address;
const BUYBACK_WALLET = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Address;
const TOKENS_GAS_WALLET_PRIVATE_KEY = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY as Hex;
const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY;

if (!TOKENS_GAS_WALLET_PRIVATE_KEY) {
  console.warn("Warning: TOKENS_GAS_WALLET_PRIVATE_KEY not set. API-based token deployment will not function.");
}

if (!DEPLOY_API_KEY) {
  console.warn("Warning: DEPLOY_API_KEY not set. API will be unprotected.");
}

if (!BUYBACK_WALLET) {
  console.warn("Warning: NEXT_PUBLIC_BUYBACK_WALLET not set. Deployments will fail.");
}

// Rate limit configurations
const HOURLY_RATE_LIMIT: RateLimitConfig = {
  maxRequests: 5,
  windowSeconds: 60 * 60,
  keyPrefix: "deploy-hourly",
};

const DAILY_RATE_LIMIT: RateLimitConfig = {
  maxRequests: 20,
  windowSeconds: 24 * 60 * 60,
  keyPrefix: "deploy-daily",
};

interface PublicDeployRequest {
  // Required
  name: string;
  symbol: string;
  creatorWallet: string;
  tokenURI: string; // IPFS URI

  /**
   * Optional numeraire (the ERC20 the pool is paired against). Must be on the
   * Base allow-list in lib/launch/numeraires.ts; anything else is a 400.
   * Omitted => WETH, which is what every launch on this route used before.
   */
  numeraire?: string;

  // Optional metadata
  description?: string;
  imageUrl?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;

  // Optional source tracking
  source?: string;
  sourceUserId?: string;
  // "agent" = a plain coin launched for an autonomous agent (X bot flow): no
  // linked app, so the coin page renders chart-only (no app-preview tab).
  tokenSource?: "minidev" | "external" | "agent";
  duneQueryId?: string;
  appUrl?: string;
  isAgentToken?: boolean;

  // Per-token buyback config. When creatorEmail is supplied AND earnkit env
  // vars are configured we provision a dedicated Turnkey wallet per token;
  // otherwise we fall back to the shared BUYBACK_WALLET. buybackPercent is
  // clamped 5–40 and defaults to 10% (matches the legacy static-buyback share).
  buybackPercent?: number;
  creatorEmail?: string;

  // Optional vesting
  vault?: {
    percentage: number;       // % of total supply to vest (1-100)
    lockupDays: number;       // cliff period in days
    vestingDays?: number;     // linear vesting after cliff in days
    recipient?: string;       // single recipient wallet
    recipients?: { address: string; percentage: number }[]; // multiple recipients, percentages relative to total supply, must sum to vault.percentage
  };

  // Note: social accounts are looked up server-side via Privy by wallet address.
  // Do NOT accept social fields from the request body.
}

export async function POST(request: NextRequest) {
  // Check authentication
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "");

  if (!apiKey || !DEPLOY_API_KEY) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Timing-safe comparison without leaking key length
  const maxLen = Math.max(apiKey.length, DEPLOY_API_KEY.length);
  const a = Buffer.alloc(maxLen);
  const b = Buffer.alloc(maxLen);
  Buffer.from(apiKey).copy(a);
  Buffer.from(DEPLOY_API_KEY).copy(b);
  const { timingSafeEqual } = await import("crypto");
  const keyMatch = timingSafeEqual(a, b) && apiKey.length === DEPLOY_API_KEY.length;
  if (!keyMatch) {
    return NextResponse.json(
      { error: "Unauthorized", message: "Invalid or missing API key." },
      { status: 401 }
    );
  }

  if (!TOKENS_GAS_WALLET_PRIVATE_KEY) {
    return NextResponse.json(
      { error: "Server configuration error", message: "Gas wallet not configured." },
      { status: 503 }
    );
  }

  const clientIp = getClientIp(request);

  // Rate limiting
  const hourlyResult = checkRateLimit(clientIp, HOURLY_RATE_LIMIT);
  if (!hourlyResult.success) {
    return NextResponse.json(
      { error: "Rate limit exceeded", retryAfter: hourlyResult.retryAfterSeconds },
      { status: 429, headers: createRateLimitHeaders(hourlyResult, HOURLY_RATE_LIMIT.maxRequests) }
    );
  }

  const dailyResult = checkRateLimit(clientIp, DAILY_RATE_LIMIT);
  if (!dailyResult.success) {
    return NextResponse.json(
      { error: "Daily rate limit exceeded", retryAfter: dailyResult.retryAfterSeconds },
      { status: 429, headers: createRateLimitHeaders(dailyResult, DAILY_RATE_LIMIT.maxRequests) }
    );
  }

  try {
    const body: PublicDeployRequest = await request.json();

    // ── Cumulative daily limit (shared with website) ──────────────────────
    const maxPerDay = parseInt(process.env.MAX_TOKENS_PER_USER_PER_DAY ?? "2", 10);
    const walletLower = (body as any).creatorWallet?.toLowerCase();
    if (walletLower) {
      const userByWallet = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.walletAddress}) = ${walletLower}`)
        .limit(1);
      if (userByWallet.length > 0) {
        const startOfDay = new Date();
        startOfDay.setUTCHours(0, 0, 0, 0);
        const todayRows = await db
          .select({ total: count() })
          .from(deployedTokens)
          .where(
            and(
              eq(deployedTokens.userId, userByWallet[0].id),
              gte(deployedTokens.createdAt, startOfDay)
            )
          );
        if ((todayRows[0]?.total ?? 0) >= maxPerDay) {
          return NextResponse.json(
            { error: `Daily token limit reached (${maxPerDay}/day). Try again tomorrow.` },
            { status: 429 }
          );
        }
      }
    }

    // ── Bot-launch revoke guard (defense in depth) ───────────────────────
    // The X-bot already pre-checks /api/linked-wallet, but enforce it AGAIN here,
    // BEFORE any irreversible on-chain mint, so a disconnected/revoked user can
    // never have a coin launched on their behalf — regardless of bot bugs, races,
    // or anything else holding the deploy key. Scoped to bot launches only;
    // website deploys are the user acting directly with their own wallet and may
    // legitimately have no linked X.
    if ((body as any).source === "x-bot") {
      if (!walletLower) {
        return NextResponse.json(
          { error: "creatorWallet is required for bot launches" },
          { status: 400 }
        );
      }
      const botUser = await db
        .select({ revoked: users.botLaunchRevoked, handle: users.twitterHandle })
        .from(users)
        .where(sql`lower(${users.walletAddress}) = ${walletLower}`)
        .limit(1);
      const linked = botUser[0];
      if (!linked || linked.revoked || !linked.handle) {
        console.warn("[API v1] Blocked x-bot deploy (not linked / revoked):", {
          walletLower,
          userFound: !!linked,
          revoked: linked?.revoked ?? null,
          hasHandle: !!linked?.handle,
        });
        return NextResponse.json(
          {
            error: "X account not linked",
            message:
              "This wallet has no linked X account, or the user has disconnected X. The bot cannot launch on their behalf.",
          },
          { status: 403 }
        );
      }
    }

    // Validate required fields
    if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return NextResponse.json({ error: "Token name is required" }, { status: 400 });
    }
    if (!body.symbol || typeof body.symbol !== "string" || body.symbol.trim().length === 0) {
      return NextResponse.json({ error: "Token symbol is required" }, { status: 400 });
    }
    if (!body.creatorWallet || !isAddress(body.creatorWallet, { strict: false })) {
      return NextResponse.json({ error: "Valid creator wallet address required" }, { status: 400 });
    }
    if (!body.tokenURI || typeof body.tokenURI !== "string" || !/^(ipfs|https):\/\//.test(body.tokenURI)) {
      return NextResponse.json({ error: "Token URI must be an ipfs:// or https:// URI" }, { status: 400 });
    }
    if (body.symbol.length > 10) {
      return NextResponse.json({ error: "Token symbol must be 10 characters or less" }, { status: 400 });
    }
    if (body.name.length > 50) {
      return NextResponse.json({ error: "Token name must be 50 characters or less" }, { status: 400 });
    }

    // ── Numeraire: SERVER-SIDE ALLOW-LIST, before anything irreversible ───
    // This route mints from the platform gas wallet, so the check must land here
    // — ahead of the RPC clients, the nonce wait and the deploy tx. A rejection
    // after the mint would orphan a live coin paired against an unvetted token.
    const DEPLOY_CHAIN_ID = 8453; // this route is Base-only
    let numeraire: Numeraire;
    if (body.numeraire === undefined || body.numeraire === null || body.numeraire === "") {
      numeraire = defaultNumeraire(DEPLOY_CHAIN_ID);
    } else {
      try {
        numeraire = assertAllowedNumeraire(DEPLOY_CHAIN_ID, body.numeraire);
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

    // Create account from gas wallet private key
    const account = privateKeyToAccount(TOKENS_GAS_WALLET_PRIVATE_KEY);

    // Reliable Base RPC: a configured provider (BASE_RPC_URL) as primary, plus
    // public endpoints for automatic failover via viem's fallback transport.
    // No Alchemy dependency — set BASE_RPC_URL to any provider you trust.
    const BASE_RPC_FALLBACKS = [
      "https://mainnet.base.org",
      "https://base.publicnode.com",
      "https://base.llamarpc.com",
      "https://base.drpc.org",
    ];
    const rpcUrls = [
      ...(process.env.BASE_RPC_URL ? [process.env.BASE_RPC_URL] : []),
      ...BASE_RPC_FALLBACKS,
    ];
    const transport = fallback(
      rpcUrls.map((url) => http(url, { timeout: 60_000 })),
      { retryCount: 2 },
    );

    console.log(
      `[API v1] RPC: ${process.env.BASE_RPC_URL ? "custom primary + " : ""}${BASE_RPC_FALLBACKS.length} public fallbacks`,
    );

    const publicClient = createPublicClient({ chain: base, transport });

    const walletClient = createWalletClient({ account, chain: base, transport });

    // Check for pending transactions
    const [confirmedNonce, pendingNonce] = await Promise.all([
      publicClient.getTransactionCount({ address: account.address }),
      publicClient.getTransactionCount({ address: account.address, blockTag: "pending" }),
    ]);

    console.log(`[API v1] Wallet ${account.address} - Confirmed: ${confirmedNonce}, Pending: ${pendingNonce}`);

    if (pendingNonce > confirmedNonce) {
      console.warn(`[API v1] ${pendingNonce - confirmedNonce} pending tx(s) detected. Waiting...`);
      const maxWait = 30000;
      const checkInterval = 3000;
      let waited = 0;

      while (waited < maxWait) {
        await new Promise((r) => setTimeout(r, checkInterval));
        waited += checkInterval;
        const currentPending = await publicClient.getTransactionCount({ address: account.address, blockTag: "pending" });
        const currentConfirmed = await publicClient.getTransactionCount({ address: account.address });
        if (currentPending === currentConfirmed) {
          console.log(`[API v1] Pending cleared after ${waited}ms`);
          break;
        }
      }

      const finalPending = await publicClient.getTransactionCount({ address: account.address, blockTag: "pending" });
      const finalConfirmed = await publicClient.getTransactionCount({ address: account.address });
      if (finalPending > finalConfirmed) {
        return NextResponse.json(
          { error: "Pending transactions detected. Try again in a few minutes.", pendingCount: finalPending - finalConfirmed },
          { status: 503 }
        );
      }
    }

    // Validate vault configuration if provided
    if (body.vault) {
      // Clanker vault limits (enforced here as 400s so buildClankerConfig never
      // throws them as an opaque 500): 1–30% of supply, lockup >= 7 days.
      if (!Number.isInteger(body.vault.percentage) || body.vault.percentage < 1 || body.vault.percentage > 30) {
        return NextResponse.json({ error: "Vault percentage must be a whole number between 1 and 30" }, { status: 400 });
      }
      if (!Number.isInteger(body.vault.lockupDays) || body.vault.lockupDays < 7) {
        return NextResponse.json({ error: "Vault lockupDays must be a whole number >= 7" }, { status: 400 });
      }
      if (body.vault.vestingDays != null && (!Number.isInteger(body.vault.vestingDays) || body.vault.vestingDays < 0)) {
        return NextResponse.json({ error: "Vault vestingDays must be a whole number >= 0" }, { status: 400 });
      }
      // Clanker's vault is single-recipient; a multi-recipient request would be
      // silently collapsed to the first (misallocating the rest). Reject it.
      if (body.vault.recipients && body.vault.recipients.length > 1) {
        return NextResponse.json(
          { error: "Multiple vault recipients are not supported on Clanker. Use a single vault recipient." },
          { status: 400 },
        );
      }
      if (body.vault.recipient && !isAddress(body.vault.recipient, { strict: false })) {
        return NextResponse.json({ error: "Invalid vault recipient address" }, { status: 400 });
      }
    }

    // Clanker reward split: platform 50 / creator 40 / MINI-buyback 10 (of the
    // post-20%-protocol-cut pool), all delivered in WETH via the fee-conversion
    // locker. No per-token buyback slot and no referrer on the server path.
    if (!ADMIN_WALLET) {
      return NextResponse.json({ error: "Server wallet configuration incomplete (ADMIN_WALLET)" }, { status: 503 });
    }
    if (!BUYBACK_WALLET || !isAddress(BUYBACK_WALLET)) {
      return NextResponse.json({ error: "Server wallet configuration incomplete (BUYBACK_WALLET)" }, { status: 503 });
    }
    // Per-token buyback is dropped on Clanker (the 3-way split has no slot; admins
    // are editable post-deploy if it's ever wanted). Reject an explicit request.
    if (typeof body.buybackPercent === "number" && body.buybackPercent > 0) {
      return NextResponse.json(
        { error: "Per-token buyback (buybackPercent) is not supported on Clanker launches. Omit it or pass 0." },
        { status: 400 },
      );
    }
    const platformWallet = ADMIN_WALLET as Address;
    const rewardRecipients = buildClankerRewardRecipients({
      platform: platformWallet,
      creator: body.creatorWallet as Address,
      miniBuyback: BUYBACK_WALLET as Address,
    });
    // Split percentages of the distributable (post-20%-cut) pool, for the response.
    const platformPct = 50;
    const creatorPct = 40;
    const effectiveMiniPct = 10;

    // Per-token buyback (Turnkey provisioning) is dropped on Clanker — no slot,
    // admins editable post-deploy. Kept as nulls for the DB insert below.
    const buybackWalletAddress: Address | null = null;
    const buybackConfigId: string | null = null;

    // Single-recipient vault (Clanker vault). Multi-recipient vesting via the
    // airdrop/merkle extension is a fast-follow; if a caller sends vault.recipients
    // we vest to the first (or the creator).
    let clankerVault:
      | { percentage: number; lockupDays: number; vestingDays?: number; recipient: Address }
      | undefined;
    if (body.vault) {
      const vaultRecipient = (body.vault.recipient ||
        body.vault.recipients?.[0]?.address ||
        body.creatorWallet) as Address;
      clankerVault = {
        percentage: body.vault.percentage,
        lockupDays: body.vault.lockupDays,
        ...(body.vault.vestingDays ? { vestingDays: body.vault.vestingDays } : {}),
        recipient: vaultRecipient,
      };
    }

    // A non-WETH numeraire must be repriced: the SDK's starting tick is a raw
    // price ratio calibrated for WETH, so applying it to MINI launches the coin
    // at ~1/1.4bn of the intended market cap. WETH resolves to 1 with no RPC.
    let ethPerNumeraireUnit: number | undefined;
    if (numeraire.symbol !== "WETH") {
      const priced = await priceNumeraireChecked(numeraire);
      if (!priced) {
        // Before any mint, and fail-closed — a mispriced launch is unrecoverable.
        return NextResponse.json(
          {
            error: `Cannot price ${numeraire.symbol} right now, so the launch tick cannot be set. Try again shortly.`,
          },
          { status: 503 },
        );
      }
      ethPerNumeraireUnit = priced.ethPerUnit;
    }

    const clankerConfig = buildClankerConfig({
      name: body.name.trim(),
      symbol: body.symbol.trim().toUpperCase(),
      tokenURI: body.tokenURI,
      image: body.imageUrl || body.tokenURI, // Clanker wants the image, not metadata JSON
      creator: body.creatorWallet as Address, // token admin + 40% reward recipient
      recipients: rewardRecipients,
      numeraire: numeraire.address,
      ...(ethPerNumeraireUnit !== undefined ? { ethPerNumeraireUnit } : {}),
      ...(clankerVault ? { vault: clankerVault } : {}),
      metadata: { description: body.description },
    });

    console.log(`[API v1] Deploying: ${body.name} (${body.symbol}) for ${body.creatorWallet} from IP ${clientIp}`);
    if (clankerVault) {
      console.log(`[API v1] Vesting: ${clankerVault.percentage}% supply, ${clankerVault.lockupDays}d cliff, ${clankerVault.vestingDays || 0}d vesting`);
    }

    // Deploy via Clanker with retry (the server gas wallet signs + pays).
    const MAX_RETRIES = 3;
    let lastError: unknown = null;
    let deployResult: { tokenAddress: Address; txHash: Hex } | null = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`[API v1] Attempt ${attempt}/${MAX_RETRIES}`);
        deployResult = await deployClankerToken(clankerConfig, {
          walletClient,
          publicClient,
        });
        break;
      } catch (err) {
        const errorStr = String(err);
        if (errorStr.includes("reverted") || errorStr.includes("execution reverted")) {
          console.error("[API v1] Contract reverted:", errorStr);
          return NextResponse.json({ error: "Deployment failed", message: "Contract execution reverted. Please try again or contact support." }, { status: 500 });
        }
        if (errorStr.includes("timeout") || errorStr.includes("ETIMEDOUT")) {
          // The deploy tx may already be broadcast+mined; retrying would double-mint
          // (double gas + an orphaned token). Do NOT retry — report unknown status so
          // the caller verifies on-chain rather than re-deploying.
          console.warn(`[API v1] Deploy timed out — not retrying (double-mint guard):`, errorStr);
          return NextResponse.json(
            {
              error: "Deployment status unknown",
              message:
                "The deploy transaction timed out awaiting confirmation. It may still have succeeded — check on-chain before retrying. Do NOT resubmit blindly.",
            },
            { status: 502 },
          );
        }
        throw err;
      }
    }

    if (!deployResult) {
      console.error("[API v1] All attempts failed:", lastError);
      return NextResponse.json({ error: "Deployment failed after retries", message: String(lastError) }, { status: 500 });
    }

    const { tokenAddress, txHash: transactionHash } = deployResult;
    // Fee claims are keyed by token, not poolId — but the coin page's chart embed
    // needs the V4 pool id, so derive it on-chain from the deployed pool. Best-effort:
    // a null (RPC hiccup) just leaves the chart unavailable, never blocks the deploy.
    // Retry through propagation lag so a just-deployed token's chart resolves.
    const poolId: string | null = await readClankerPoolId(tokenAddress, 8453, {
      retries: 6,
      retryDelayMs: 1500,
    });
    // Launch-time market cap in ETH (display-only) from the pool's initial price.
    const startingMarketCapEth = poolId
      ? await readStartingMarketCapEth(tokenAddress, poolId, 8453, numeraire.address)
      : null;
    const hookAddress = CLANKER_BASE.dynamicHookV2;
    console.log("[API v1] Token deployed at:", tokenAddress, "tx:", transactionHash, "poolId:", poolId);

    // Per-token buyback activation (Turnkey Phase 2) removed on Clanker.

    // Verify name/symbol on-chain (don't trust body)
    const publicClientForVerify = createPublicClient({ chain: base, transport });
    const ERC20_READ_ABI = [
      { name: "name", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
      { name: "symbol", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
    ] as const;
    let verifiedName = body.name.trim();
    let verifiedSymbol = body.symbol.trim().toUpperCase();
    try {
      const [onChainName, onChainSymbol] = await Promise.all([
        publicClientForVerify.readContract({ address: tokenAddress, abi: ERC20_READ_ABI, functionName: "name" }),
        publicClientForVerify.readContract({ address: tokenAddress, abi: ERC20_READ_ABI, functionName: "symbol" }),
      ]);
      verifiedName = onChainName as string;
      verifiedSymbol = onChainSymbol as string;
      console.log("[API v1] On-chain verified: name=", verifiedName, "symbol=", verifiedSymbol);
    } catch (verifyErr) {
      console.warn("[API v1] Could not verify name/symbol on-chain, using body values");
    }

    // Save to database
    let dbPersisted = true;
    try {
      let userId: string;

      // Look up verified socials from Privy by wallet address
      const privySocials = await getVerifiedSocialsByWallet(body.creatorWallet);
      console.log("[API v1] Privy socials for", body.creatorWallet, ":", privySocials ? { twitter: privySocials.twitter?.username, farcaster: privySocials.farcaster?.username } : "not found");

      const walletNorm = body.creatorWallet.toLowerCase();

      // Case-insensitive match: wallet_address is stored mixed-case on older rows
      // (EIP-55 checksum). A plain eq against the lowercased input misses those
      // rows and spawns a duplicate handle-less user (the "anon" attribution bug).
      const existingUser = await db
        .select()
        .from(users)
        .where(sql`lower(${users.walletAddress}) = ${walletNorm}`)
        .limit(1);

      if (existingUser.length > 0) {
        userId = existingUser[0].id;
        await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
      } else {
        const apiUserId = `api_${body.source || "external"}_${nanoid(8)}`;
        const newUser = await db
          .insert(users)
          .values({ id: apiUserId, walletAddress: walletNorm, lastLoginAt: new Date() })
          .returning();
        userId = newUser[0].id;
      }

      // Creator socials for attribution. Prefer the live Privy-by-wallet lookup,
      // but fall back to the VERIFIED handle already stored on the user's row
      // (written by the Privy-authenticated /api/link-twitter flow). Without this
      // fallback, a bot/API deploy whose wallet->socials Privy lookup misses —
      // e.g. the user is linked in our DB but Privy's by-wallet lookup returns no
      // twitter — would store a null handle and the token renders as "anon".
      // A user who has revoked/disconnected X has a null twitterHandle on their
      // row, so this correctly yields null (no attribution) for them.
      const creatorTwitterHandle =
        privySocials?.twitter?.username || existingUser[0]?.twitterHandle || null;
      const creatorTwitterUserId =
        privySocials?.twitter?.subject || existingUser[0]?.twitterUserId || null;

      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,
        tokenAddress: tokenAddress as string,
        name: verifiedName,
        symbol: verifiedSymbol,
        decimals: 18,
        totalSupply: "100000000000000000000000000000",
        txHash: transactionHash,
        // The platform-shown deployer is the CREATOR's reward wallet, never the
        // gas wallet that signed the tx (this path is also gas-sponsored). The gas
        // wallet remains the on-chain tx sender; only our DB attribution changes.
        deployerAddress: body.creatorWallet,
        tokenAdmin: body.creatorWallet,
        originalAdmin: body.creatorWallet,
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        // http(s) only — these render as links on the coin page (stored-XSS guard).
        socialMediaUrls: sanitizeSocialUrls([
          ...(body.website ? [{ platform: "website", url: body.website }] : []),
          ...(body.twitter ? [{ platform: "twitter", url: body.twitter }] : []),
          ...(body.telegram ? [{ platform: "telegram", url: body.telegram }] : []),
          ...(body.farcaster ? [{ platform: "farcaster", url: body.farcaster }] : []),
        ]),
        protocol: "clanker",
        chainId: 8453,
        poolId: poolId,
        poolHook: hookAddress,
        locker: CLANKER_BASE.lpLockerFeeConversion,
        pairedToken: numeraire.address,
        feeType: "dynamic",
        feeConfig: FEE_CONFIGS.Dynamic3,
        // Vault/vesting — so the coin page's Tokenomics reflects the on-chain vault.
        vaultAddress: clankerVault?.recipient || null,
        vaultPercentage: clankerVault?.percentage ?? null,
        vaultLockupSeconds: clankerVault ? clankerVault.lockupDays * 86400 : null,
        vaultVestingSeconds: clankerVault?.vestingDays ? clankerVault.vestingDays * 86400 : null,
        startingMarketCapEth,
        rewardRecipients: rewardRecipients.map((r) => ({
          recipient: r.recipient,
          admin: r.admin,
          bps: r.bps,
        })),
        contextInterface: "tokens.fun",
        contextPlatform: "api",
        source: body.source || "api",
        sourceUserId: body.sourceUserId || null,
        isVerified: false,
        isActive: true,
        isAgentToken: body.isAgentToken || false,
        // Social accounts: live Privy lookup, falling back to the verified handle
        // stored on the user's row (see creatorTwitterHandle/UserId above).
        creatorFarcasterFid: privySocials?.farcaster?.fid || null,
        creatorFarcasterUsername: privySocials?.farcaster?.username || null,
        creatorTwitterHandle,
        creatorTwitterUserId,
        tokenSource: body.tokenSource || "minidev",
        appUrl: body.appUrl || null,
        duneQueryIds: body.duneQueryId ? [body.duneQueryId] : null,
        // Per-token buyback dropped on Clanker.
        buybackWalletAddress: null,
        buybackConfigId: null,
        buybackPercent: 0,
        deployedAt: new Date(),
      });

      console.log("[API v1] Token saved to database");
    } catch (dbError) {
      console.error("[API v1] Failed to save to database:", dbError);
      // The token minted on-chain but has no DB row — the fee cron won't ever
      // claim its fees. Alert loudly for manual reconciliation instead of hiding it.
      dbPersisted = false;
      Sentry.captureException(dbError, {
        level: "error",
        tags: { route: "v1-deploy", stage: "db-insert" },
        extra: { tokenAddress, txHash: transactionHash },
      });
    }

    return NextResponse.json({
      success: true,
      dbPersisted,
      ...(dbPersisted
        ? {}
        : { warning: "Token minted on-chain but not recorded in our DB; queued for reconciliation." }),
      tokenAddress,
      txHash: transactionHash,
      poolId,
      urls: {
        tokensfun: `https://tokens.fun/coin/${tokenAddress}`,
        basescan: `https://basescan.org/address/${tokenAddress}`,
      },
      miniBuyback: { configured: true, wallet: BUYBACK_WALLET, percent: effectiveMiniPct },
      feeSplit: {
        platform: platformPct,
        creator: creatorPct,
        miniBuyback: effectiveMiniPct,
        clankerProtocol: 20, // taken off the top of gross LP fees
        note: "Reward percentages are of the post-protocol-cut pool; Clanker takes 20% of gross LP fees. All fees delivered in WETH.",
      },
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { route: "v1-deploy" } });
    console.error("[API v1] Error:", error);
    return NextResponse.json(
      { error: "Internal server error", message: "An unexpected error occurred. Please try again or contact support." },
      { status: 500 }
    );
  }
}

// GET endpoint for health check / API docs
export async function GET(request: NextRequest) {
  const apiKey = request.headers.get("authorization")?.replace("Bearer ", "")
    || request.headers.get("x-api-key");
  if (!apiKey || !DEPLOY_API_KEY || apiKey !== DEPLOY_API_KEY) {
    return NextResponse.json({ status: "operational" });
  }
  return NextResponse.json({
    name: "Tokens.fun Token Deployment API (Doppler Protocol)",
    version: "2.0.0",
    status: "operational",
    documentation: {
      endpoint: "POST /api/v1/deploy",
      description: "Deploy a new token on Base via Doppler Multicurve",
      authentication: { type: "Bearer Token", header: "Authorization: Bearer YOUR_DEPLOY_API_KEY" },
      requiredFields: {
        name: "Token name (string, max 50 chars)",
        symbol: "Token symbol (string, max 10 chars)",
        creatorWallet: "Creator's wallet address (0x...)",
        tokenURI: "IPFS URI for token metadata (ipfs://...)",
      },
      optionalFields: {
        description: "Token description",
        imageUrl: "Display image URL",
        website: "Website URL",
        twitter: "Twitter/X URL",
        telegram: "Telegram URL",
        farcaster: "Farcaster URL",
      },
    },
  });
}
