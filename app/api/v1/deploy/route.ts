import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { DopplerV4, type Beneficiary, type DeployConfig } from "@/sdk";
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
    if (!body.tokenURI || typeof body.tokenURI !== "string" || !body.tokenURI.startsWith("ipfs://")) {
      return NextResponse.json({ error: "Token URI must be a valid IPFS URI (ipfs://...)" }, { status: 400 });
    }
    if (body.symbol.length > 10) {
      return NextResponse.json({ error: "Token symbol must be 10 characters or less" }, { status: 400 });
    }
    if (body.name.length > 50) {
      return NextResponse.json({ error: "Token name must be 50 characters or less" }, { status: 400 });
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
      if (!Number.isInteger(body.vault.percentage) || body.vault.percentage < 1 || body.vault.percentage > 100) {
        return NextResponse.json({ error: "Vault percentage must be a whole number between 1 and 100" }, { status: 400 });
      }
      if (!Number.isInteger(body.vault.lockupDays) || body.vault.lockupDays < 1) {
        return NextResponse.json({ error: "Vault lockupDays must be a whole number >= 1" }, { status: 400 });
      }
      if (body.vault.vestingDays != null && (!Number.isInteger(body.vault.vestingDays) || body.vault.vestingDays < 0)) {
        return NextResponse.json({ error: "Vault vestingDays must be a whole number >= 0" }, { status: 400 });
      }
      if (body.vault.recipients && body.vault.recipients.length > 0) {
        // Recipient percentages are relative to total supply — must sum exactly to vault.percentage
        const recipientSum = body.vault.recipients.reduce((s, r) => s + r.percentage, 0);
        if (recipientSum !== body.vault.percentage) {
          return NextResponse.json(
            { error: `Vault recipient percentages must sum exactly to the vault percentage (${body.vault.percentage}%). Got ${recipientSum}%.` },
            { status: 400 }
          );
        }
        for (const r of body.vault.recipients) {
          if (!isAddress(r.address, { strict: false })) {
            return NextResponse.json({ error: `Invalid recipient address: ${r.address}` }, { status: 400 });
          }
          if (!Number.isInteger(r.percentage) || r.percentage <= 0) {
            return NextResponse.json({ error: `Recipient percentage must be a whole number > 0 for ${r.address}` }, { status: 400 });
          }
        }
      }
      if (body.vault.recipient && !isAddress(body.vault.recipient, { strict: false })) {
        return NextResponse.json({ error: "Invalid vault recipient address" }, { status: 400 });
      }
    }

    // Initialize Doppler SDK
    const doppler = new DopplerV4({
      publicClient: publicClient as any,
      walletClient: walletClient as any,
    });

    // Swap fees: 100% to treasury as WETH. LP fees: dynamic creator/buyback
    // split (default 85/10 to match legacy behavior) + Doppler 5% protocol cut.
    if (!ADMIN_WALLET) {
      return NextResponse.json({ error: "Server wallet configuration incomplete (ADMIN_WALLET)" }, { status: 503 });
    }
    const platformWallet = ADMIN_WALLET;

    // Shared MINI buyback: a fixed cut of every token's LP fees to the platform
    // buyback wallet, later swapped → WETH → MINI → burned.
    const miniPctRaw = Number(process.env.MINI_BUYBACK_PERCENT);
    const miniPct = Number.isFinite(miniPctRaw) ? Math.max(0, Math.min(95, Math.round(miniPctRaw))) : 10;
    const miniBuybackEnabled = miniPct > 0 && !!BUYBACK_WALLET && isAddress(BUYBACK_WALLET);
    const effectiveMiniPct = miniBuybackEnabled ? miniPct : 0;

    const buybackPctRaw = typeof body.buybackPercent === "number" ? body.buybackPercent : 0;
    const buybackPct = Math.max(0, Math.min(95, Math.round(buybackPctRaw)));
    const creatorPct = 100 - buybackPct - effectiveMiniPct - 5; // -5 Doppler, -effectiveMiniPct shared MINI buyback; no referrer in v1 API
    if (creatorPct < 0) {
      return NextResponse.json(
        { error: `Invalid buybackPercent ${buybackPct} — creator share would be ${creatorPct}% after MINI buyback (${effectiveMiniPct}%) and Doppler (5%)` },
        { status: 400 },
      );
    }

    // Phase 1: provision a Turnkey wallet (skipped if buybackPct === 0).
    // Hard failure if the caller requested a buyback but earnkit can't
    // provision — no silent fallback to a shared static wallet. The API user
    // can either retry or re-call with buybackPercent=0 to opt out.
    const earnkitUrl = process.env.EARNKIT_INTERNAL_URL;
    const earnkitSecret = process.env.EARNKIT_INTERNAL_SECRET;
    const buybackTokenId = nanoid();
    let buybackWalletAddress: Address | null = null;
    let buybackConfigId: string | null = null;
    if (buybackPct > 0) {
      if (!earnkitUrl || !earnkitSecret) {
        return NextResponse.json(
          {
            error: "Buyback provisioning is not configured on this server. Pass buybackPercent: 0 to skip.",
          },
          { status: 503 },
        );
      }
      if (!body.creatorEmail) {
        return NextResponse.json(
          {
            error: "creatorEmail is required when buybackPercent > 0 (used as the Turnkey sub-org root authenticator). Pass buybackPercent: 0 to skip.",
          },
          { status: 400 },
        );
      }
      try {
        const provisionRes = await fetch(
          `${earnkitUrl.replace(/\/$/, "")}/api/internal/provision-token-buyback-wallet`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-internal-secret": earnkitSecret },
            body: JSON.stringify({
              tokenId: buybackTokenId,
              creatorAddress: body.creatorWallet,
              userEmail: body.creatorEmail,
            }),
          },
        );
        if (!provisionRes.ok) {
          const errText = await provisionRes.text().catch(() => "");
          return NextResponse.json(
            {
              error: `Buyback wallet provisioning failed (${provisionRes.status}): ${errText.slice(0, 200) || "unknown"}. Retry, or pass buybackPercent: 0 to skip.`,
            },
            { status: 502 },
          );
        }
        const provisionData = await provisionRes.json();
        if (!provisionData.walletAddress || !provisionData.configId) {
          return NextResponse.json(
            { error: "Buyback provisioning response incomplete (missing walletAddress or configId)" },
            { status: 502 },
          );
        }
        buybackWalletAddress = provisionData.walletAddress as Address;
        buybackConfigId = provisionData.configId as string;
      } catch (provisionErr) {
        return NextResponse.json(
          {
            error: `Buyback provisioning unreachable: ${
              provisionErr instanceof Error ? provisionErr.message : String(provisionErr)
            }. Retry, or pass buybackPercent: 0 to skip.`,
          },
          { status: 502 },
        );
      }
    }

    const beneficiaries: Beneficiary[] = [
      { address: body.creatorWallet as Address, sharePercent: creatorPct },
      ...(buybackWalletAddress && buybackPct > 0
        ? [{ address: buybackWalletAddress, sharePercent: buybackPct }]
        : []),
      ...(miniBuybackEnabled
        ? [{ address: BUYBACK_WALLET, sharePercent: effectiveMiniPct }]
        : []),
    ];

    // Build vesting config for SDK (convert percentages from total-supply-relative to vault-relative)
    let vestingConfig: DeployConfig["vesting"] | undefined;
    if (body.vault) {
      vestingConfig = {
        percentage: body.vault.percentage,
        lockupDays: body.vault.lockupDays,
        vestingDays: body.vault.vestingDays,
      };
      if (body.vault.recipients && body.vault.recipients.length > 0) {
        // Convert from total-supply-relative to vault-relative (SDK expects sum to 100%)
        vestingConfig.recipients = body.vault.recipients.map(r => ({
          address: r.address as Address,
          percentage: (r.percentage / body.vault!.percentage) * 100,
        }));
      } else if (body.vault.recipient) {
        vestingConfig.recipient = body.vault.recipient as Address;
      } else {
        // Default: vesting goes to creator wallet
        vestingConfig.recipient = body.creatorWallet as Address;
      }
    }

    console.log(`[API v1] Deploying: ${body.name} (${body.symbol}) for ${body.creatorWallet} from IP ${clientIp}`);
    if (vestingConfig) {
      console.log(`[API v1] Vesting: ${vestingConfig.percentage}% supply, ${vestingConfig.lockupDays}d cliff, ${vestingConfig.vestingDays || 0}d vesting`);
    }

    // Deploy with retry logic
    const MAX_RETRIES = 3;
    let lastError: unknown = null;
    let deployResult: { tokenAddress: Address; poolId: Hex; transactionHash: string; hookAddress: Address; protocolBeneficiary: Address; treasuryAddress: Address } | null = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`[API v1] Attempt ${attempt}/${MAX_RETRIES}`);
        deployResult = await doppler.deploy({
          name: body.name.trim(),
          symbol: body.symbol.trim().toUpperCase(),
          tokenURI: body.tokenURI,
          treasuryAddress: platformWallet,
          beneficiaries,
          vesting: vestingConfig,
        });
        break;
      } catch (err) {
        const errorStr = String(err);
        if (errorStr.includes("reverted") || errorStr.includes("execution reverted")) {
          console.error("[API v1] Contract reverted:", errorStr);
          return NextResponse.json({ error: "Deployment failed", message: "Contract execution reverted. Please try again or contact support." }, { status: 500 });
        }
        if (errorStr.includes("timeout") || errorStr.includes("ETIMEDOUT")) {
          console.warn(`[API v1] Attempt ${attempt} timed out`);
          lastError = err;
          if (attempt < MAX_RETRIES) {
            await new Promise((r) => setTimeout(r, 2000 * attempt));
            continue;
          }
        }
        throw err;
      }
    }

    if (!deployResult) {
      console.error("[API v1] All attempts failed:", lastError);
      return NextResponse.json({ error: "Deployment failed after retries", message: String(lastError) }, { status: 500 });
    }

    const { tokenAddress, poolId, transactionHash, hookAddress, protocolBeneficiary } = deployResult;
    console.log("[API v1] Token deployed at:", tokenAddress, "poolId:", poolId);

    // Phase 2: attach the buyback policy now that the token address exists.
    // Failures here are captured server-side on the SharedSplitBuybackConfig
    // row (lastActivationError, activationAttempts) and the earnkit worker
    // retries on a backoff. The token is already on-chain so we don't block
    // the response, but the response includes activation status so the API
    // user knows the buyback is queued for retry rather than working.
    let buybackActivated = false;
    let buybackActivationError: string | null = null;
    if (buybackConfigId && buybackWalletAddress && earnkitUrl && earnkitSecret) {
      try {
        const activateRes = await fetch(
          `${earnkitUrl.replace(/\/$/, "")}/api/internal/activate-token-buyback`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-internal-secret": earnkitSecret },
            body: JSON.stringify({
              configId: buybackConfigId,
              tokenAddress,
              swapVenue: "UNISWAP_V4",
              v4PoolHook: hookAddress,
              v4PairedToken: "0x4200000000000000000000000000000000000006",
              v4TickSpacing: 200,
              v4FeeFlag: 0x800000,
            }),
          },
        );
        if (activateRes.ok) {
          buybackActivated = true;
        } else {
          const errText = await activateRes.text().catch(() => "");
          buybackActivationError = `${activateRes.status}: ${errText.slice(0, 300)}`;
          console.warn(`[API v1] Buyback activation failed:`, buybackActivationError);
        }
      } catch (activateErr) {
        buybackActivationError =
          activateErr instanceof Error ? activateErr.message : String(activateErr);
        console.warn("[API v1] Buyback activation threw:", activateErr);
      }
    }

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
        deployerAddress: account.address as string,
        tokenAdmin: body.creatorWallet,
        originalAdmin: body.creatorWallet,
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        socialMediaUrls: body.website || body.twitter || body.telegram || body.farcaster
          ? [
              ...(body.website ? [{ platform: "website", url: body.website }] : []),
              ...(body.twitter ? [{ platform: "twitter", url: body.twitter }] : []),
              ...(body.telegram ? [{ platform: "telegram", url: body.telegram }] : []),
              ...(body.farcaster ? [{ platform: "farcaster", url: body.farcaster }] : []),
            ]
          : null,
        poolId: poolId as string,
        poolHook: hookAddress,
        pairedToken: "0x4200000000000000000000000000000000000006",
        feeType: "rehype",
        feeConfig: null,
        rewardRecipients: [
          ...beneficiaries.map((b) => ({ recipient: b.address, admin: b.address, bps: Math.round(b.sharePercent * 100) })),
          { recipient: protocolBeneficiary, admin: protocolBeneficiary, bps: 500 },
        ],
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
        // Per-token buyback (null when buybackPct === 0 — opted out)
        buybackWalletAddress: buybackWalletAddress
          ? buybackWalletAddress.toLowerCase()
          : null,
        buybackConfigId: buybackConfigId,
        buybackPercent: buybackPct,
        deployedAt: new Date(),
      });

      console.log("[API v1] Token saved to database");
    } catch (dbError) {
      console.error("[API v1] Failed to save to database:", dbError);
    }

    return NextResponse.json({
      success: true,
      tokenAddress,
      txHash: transactionHash,
      poolId,
      urls: {
        tokensfun: `https://tokens.fun/coin/${tokenAddress}`,
        basescan: `https://basescan.org/address/${tokenAddress}`,
      },
      miniBuyback: miniBuybackEnabled
        ? { configured: true, wallet: BUYBACK_WALLET, percent: effectiveMiniPct }
        : { configured: false, reason: "MINI_BUYBACK_PERCENT is 0 or NEXT_PUBLIC_BUYBACK_WALLET unset" },
      feeSplit: {
        creator: creatorPct,
        creatorBuyback: buybackPct,
        miniBuyback: effectiveMiniPct,
        doppler: 5,
      },
      buyback:
        buybackPct === 0
          ? { configured: false, reason: "buybackPercent: 0 — buyback disabled by caller" }
          : {
              configured: true,
              configId: buybackConfigId,
              walletAddress: buybackWalletAddress,
              percent: buybackPct,
              activated: buybackActivated,
              ...(buybackActivationError
                ? {
                    activationError: buybackActivationError,
                    note: "Worker will auto-retry; you can also POST to /api/internal/retry-token-buyback-activation { configId } on the earnkit backend.",
                  }
                : {}),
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
