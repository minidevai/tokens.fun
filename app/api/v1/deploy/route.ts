import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { FEE_CONFIGS } from "clanker-sdk";
import { buildClankerRewardRecipients, buildEarnKitRewardRecipients, EARNKIT_REWARD_BPS, type ClankerRewardRecipient } from "@/lib/launch/clankerRewards";
import { buildClankerConfig } from "@/lib/launch/clankerConfig";
import { deployClankerToken } from "@/lib/launch/clankerDeploy";
import { assertAllowedNumeraire, defaultNumeraire, type Numeraire } from "@/lib/launch/numeraires";
import { priceNumeraireChecked } from "@/lib/launch/numerairePrice";
import { readClankerPoolId, readStartingMarketCapEth } from "@/lib/server/verifyClankerRecipients";
import { resolveTokenPoolId } from "@/lib/launch/poolId";
import { getChain, isSupportedChain, SUPPORTED_CHAIN_IDS, DEFAULT_CHAIN_ID } from "@/lib/chains/registry";
import { chainTransport } from "@/lib/launch/chainRpc";
import { sanitizeSocialUrls } from "@/lib/validation/appUrl";
import { getVerifiedSocialsByWallet } from "@/lib/auth/verifyPrivyToken";
import { deployCaller } from "@/lib/auth/deployKey";
import {
  createWalletClient,
  createPublicClient,
  isAddress,
  zeroAddress,
  type Hex,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { nanoid } from "nanoid";
import { eq, and, or, gte, count, sql, inArray, desc, asc } from "drizzle-orm";
import {
  checkRateLimit,
  getClientIp,
  createRateLimitHeaders,
  type RateLimitConfig,
} from "@/lib/rateLimit";

/**
 * Public Token Deployment API (Doppler Protocol)
 *
 * Deploys tokens via Doppler Multicurve on any supported chain — Base (default),
 * Robinhood, or Arbitrum — selected with the optional `chainId` field.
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
// EarnKit's split (v2.13): the Safe that stands in for "platform" on EarnKit
// coins. EARNKIT_BONUS_WALLET (v2.5's builder bonus wallet, = Railway's
// CAMPAIGN_PAYOUT_PRIVATE_KEY address) is optional: when set and valid it is
// only kept out of the creator slot; otherwise it is ignored.
const EARNKIT_SAFE = process.env.EARNKIT_SAFE as Address;
const EARNKIT_BONUS_WALLET = process.env.EARNKIT_BONUS_WALLET as Address;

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
   * Chain to launch on. Must be one of SUPPORTED_CHAIN_IDS (Base 8453,
   * Robinhood 4663, Arbitrum 42161); anything else is a 400.
   * Omitted => Base, which is what every launch on this route did before.
   */
  chainId?: number;

  /**
   * Optional numeraire (the ERC20 the pool is paired against). Must be on the
   * launch chain's allow-list in lib/launch/numeraires.ts; anything else is a 400.
   * Omitted => that chain's default (WETH).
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

/** The chain the EarnKit 4-way split applies on (Base mainnet). */
const BASE_CHAIN_ID = 8453;

// EarnKit-key launches get their OWN per-wallet cap, separate from the
// website's calendar-day cap below. An audit found EarnKit launches counting
// against (and exhausting) the website's MAX_TOKENS_PER_USER_PER_DAY limit —
// this gives EarnKit its own rolling 24h window, counting only EarnKit
// launches, so the two never interfere with each other.
const EARNKIT_MAX_LAUNCHES_PER_WALLET_PER_DAY = 10;
const ROLLING_DAY_MS = 24 * 60 * 60 * 1000;

/** Whether every address differs from the others (case-insensitive). */
function distinctWallets(addresses: string[]): boolean {
  const lower = addresses.map((a) => a.toLowerCase());
  return new Set(lower).size === lower.length;
}

/**
 * 429 for the EarnKit per-wallet cap. `retry_after` is given both ways — an
 * ISO timestamp (`at`) and seconds-from-now (`seconds`) — so a caller can
 * either poll a wall-clock time or just sleep the header. The `Retry-After`
 * header carries the seconds form, matching the HTTP convention.
 */
function earnkitRateLimitResponse(retryAt: Date) {
  const seconds = Math.max(0, Math.ceil((retryAt.getTime() - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: `EarnKit daily launch limit reached (${EARNKIT_MAX_LAUNCHES_PER_WALLET_PER_DAY}/wallet/day). Try again after ${retryAt.toISOString()}.`,
      retry_after: { at: retryAt.toISOString(), seconds },
      minted: false,
    },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

export async function POST(request: NextRequest) {
  // Check authentication
  const caller = deployCaller(request.headers.get("authorization"));
  if (!caller) {
    return NextResponse.json(
      { error: "Unauthorized", message: "Invalid or missing API key.", minted: false },
      { status: 401 }
    );
  }

  if (!TOKENS_GAS_WALLET_PRIVATE_KEY) {
    return NextResponse.json(
      { error: "Server configuration error", message: "Gas wallet not configured." },
      { status: 503 }
    );
  }

  // EarnKit's fee-split config, checked immediately alongside the gas wallet: a missing/invalid
  // Safe must 503 before any DB read, bot-revoke lookup, or nonce wait — not just before the
  // mint — so a misconfiguration never burns a daily-limit slot or a duplicate-launch check for
  // nothing. EARNKIT_BONUS_WALLET is not required (v2.13).
  if (caller === "earnkit" && (!EARNKIT_SAFE || !isAddress(EARNKIT_SAFE))) {
    return NextResponse.json({ error: "EarnKit fee split isn't configured" }, { status: 503 });
  }
  // A Safe or buyback wallet set to the zero address would send its slot's fees nowhere: same 503,
  // same place, before anything is read or minted.
  if (caller === "earnkit" && [EARNKIT_SAFE, BUYBACK_WALLET].some((w) => w?.toLowerCase() === zeroAddress)) {
    return NextResponse.json({ error: "EarnKit fee split isn't configured" }, { status: 503 });
  }
  // The split's fixed wallets must be distinct: a Safe equal to the buyback would merge the two
  // slots. Same 503, same place, before anything is read or minted.
  if (caller === "earnkit" && !distinctWallets([EARNKIT_SAFE, ...(BUYBACK_WALLET ? [BUYBACK_WALLET] : [])])) {
    return NextResponse.json({ error: "EarnKit fee split isn't configured" }, { status: 503 });
  }

  const clientIp = getClientIp(request);

  // Rate limiting
  // EarnKit's launches all come from its one server IP; its per-creator-wallet cap below still applies.
  if (caller !== "earnkit") {
    const hourlyResult = checkRateLimit(clientIp, HOURLY_RATE_LIMIT);
    if (!hourlyResult.success) {
      return NextResponse.json(
        { error: "Rate limit exceeded", retryAfter: hourlyResult.retryAfterSeconds, minted: false },
        { status: 429, headers: createRateLimitHeaders(hourlyResult, HOURLY_RATE_LIMIT.maxRequests) }
      );
    }

    const dailyResult = checkRateLimit(clientIp, DAILY_RATE_LIMIT);
    if (!dailyResult.success) {
      return NextResponse.json(
        { error: "Daily rate limit exceeded", retryAfter: dailyResult.retryAfterSeconds, minted: false },
        { status: 429, headers: createRateLimitHeaders(dailyResult, DAILY_RATE_LIMIT.maxRequests) }
      );
    }
  }

  try {
    const body: PublicDeployRequest = await request.json();

    // ── Daily launch limit ────────────────────────────────────────────────
    // EarnKit-key launches get their own rolling-24h, EarnKit-only cap (see
    // EARNKIT_MAX_LAUNCHES_PER_WALLET_PER_DAY above). Every other caller
    // (the website) keeps the original cumulative calendar-day cap, counting
    // every launch regardless of source — unchanged from before this split.
    const walletLower = (body as any).creatorWallet?.toLowerCase();
    if (walletLower) {
      const userByWallet = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.walletAddress}) = ${walletLower}`)
        .limit(1);
      if (userByWallet.length > 0) {
        const userId = userByWallet[0].id;
        if (caller === "earnkit") {
          const rollingStart = new Date(Date.now() - ROLLING_DAY_MS);
          const earnkitWindow = and(
            eq(deployedTokens.userId, userId),
            eq(deployedTokens.source, "earnkit"),
            gte(deployedTokens.createdAt, rollingStart),
          );
          const earnkitCountRows = await db
            .select({ total: count() })
            .from(deployedTokens)
            .where(earnkitWindow);
          const earnkitCount = earnkitCountRows[0]?.total ?? 0;
          if (earnkitCount >= EARNKIT_MAX_LAUNCHES_PER_WALLET_PER_DAY) {
            // The next slot opens when the OLDEST launch in the current window
            // ages past 24h — that's when the count drops below the cap.
            const oldestRows = await db
              .select({ createdAt: deployedTokens.createdAt })
              .from(deployedTokens)
              .where(earnkitWindow)
              .orderBy(asc(deployedTokens.createdAt))
              .limit(1);
            const oldestCreatedAt = oldestRows[0]?.createdAt ?? new Date();
            const retryAt = new Date(new Date(oldestCreatedAt).getTime() + ROLLING_DAY_MS);
            return earnkitRateLimitResponse(retryAt);
          }
        } else {
          const maxPerDay = parseInt(process.env.MAX_TOKENS_PER_USER_PER_DAY ?? "2", 10);
          const startOfDay = new Date();
          startOfDay.setUTCHours(0, 0, 0, 0);
          const todayRows = await db
            .select({ total: count() })
            .from(deployedTokens)
            .where(
              and(
                eq(deployedTokens.userId, userId),
                gte(deployedTokens.createdAt, startOfDay)
              )
            );
          if ((todayRows[0]?.total ?? 0) >= maxPerDay) {
            return NextResponse.json(
              { error: `Daily token limit reached (${maxPerDay}/day). Try again tomorrow.`, minted: false },
              { status: 429 }
            );
          }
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
    let botTwitterUserId: string | null = null;
    if ((body as any).source === "x-bot") {
      if (!walletLower) {
        return NextResponse.json(
          { error: "creatorWallet is required for bot launches", minted: false },
          { status: 400 }
        );
      }
      const botUser = await db
        .select({
          revoked: users.botLaunchRevoked,
          handle: users.twitterHandle,
          // Server-resolved X identity — the duplicate guard keys on THIS, not on
          // the caller-supplied body.sourceUserId (never trust the client).
          twitterUserId: users.twitterUserId,
        })
        .from(users)
        .where(sql`lower(${users.walletAddress}) = ${walletLower}`)
        .limit(1);
      const linked = botUser[0];
      botTwitterUserId = linked?.twitterUserId ?? null;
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
            minted: false,
          },
          { status: 403 }
        );
      }
    }

    // Validate required fields
    if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return NextResponse.json({ error: "Token name is required", minted: false }, { status: 400 });
    }
    if (!body.symbol || typeof body.symbol !== "string" || body.symbol.trim().length === 0) {
      return NextResponse.json({ error: "Token symbol is required", minted: false }, { status: 400 });
    }
    if (!body.creatorWallet || !isAddress(body.creatorWallet, { strict: false })) {
      return NextResponse.json({ error: "Valid creator wallet address required", minted: false }, { status: 400 });
    }
    // An EarnKit creator can never be one of the split's own wallets (the creator administers its
    // slot), nor a set bonus wallet: that is the hot payout key, which must never control a slot.
    // Compared one by one, so a bonus wallet that happens to equal the Safe or buyback is harmless.
    const creatorLower = body.creatorWallet.toLowerCase();
    const reservedWallets = [
      EARNKIT_SAFE,
      ...(BUYBACK_WALLET ? [BUYBACK_WALLET] : []),
      // Not strict: a bonus wallet whose checksum is wrong is still the same address, still kept out.
      ...(EARNKIT_BONUS_WALLET && isAddress(EARNKIT_BONUS_WALLET, { strict: false }) ? [EARNKIT_BONUS_WALLET] : []),
    ];
    if (caller === "earnkit" && reservedWallets.some((w) => w.toLowerCase() === creatorLower)) {
      return NextResponse.json(
        { error: "creatorWallet can't be EarnKit's Safe or the MINI buyback wallet", minted: false },
        { status: 400 },
      );
    }
    if (!body.tokenURI || typeof body.tokenURI !== "string" || !/^(ipfs|https):\/\//.test(body.tokenURI)) {
      return NextResponse.json({ error: "Token URI must be an ipfs:// or https:// URI", minted: false }, { status: 400 });
    }
    if (body.symbol.length > 10) {
      return NextResponse.json({ error: "Token symbol must be 10 characters or less", minted: false }, { status: 400 });
    }
    if (body.name.length > 50) {
      return NextResponse.json({ error: "Token name must be 50 characters or less", minted: false }, { status: 400 });
    }

    // ── Chain: SERVER-SIDE ALLOW-LIST, before anything irreversible ──────
    // The caller names the chain (the X-bot passes through what the user asked
    // for in their tweet). Only the registry's chains are admissible, and the
    // check lands here — ahead of the RPC clients, the nonce wait and the deploy
    // tx — because a rejection after the mint orphans a live coin.
    // Non-integer / unknown / spoofed values are rejected, never coerced.
    const DEPLOY_CHAIN_ID: number = body.chainId === undefined || body.chainId === null
      ? DEFAULT_CHAIN_ID
      : (body.chainId as number);
    if (
      typeof DEPLOY_CHAIN_ID !== "number" ||
      !Number.isInteger(DEPLOY_CHAIN_ID) ||
      !isSupportedChain(DEPLOY_CHAIN_ID)
    ) {
      return NextResponse.json(
        {
          error: "Unsupported chainId",
          message: `chainId must be one of: ${SUPPORTED_CHAIN_IDS.join(", ")}.`,
          minted: false,
        },
        { status: 400 },
      );
    }
    const launchChain = getChain(DEPLOY_CHAIN_ID);

    // ── Duplicate-launch guard (X-BOT LAUNCHES ONLY) ─────────────────────
    // An "announcement" tweet ("just launched $CTT, it's live at …") reads a lot
    // like an ask, and the LLM parser can misread it. This is the deterministic
    // backstop: one ticker per X author, GLOBALLY across chains (decision
    // 2026-08-18) — a re-ask, an announcement, or a cross-chain "launch it on
    // arbitrum too" all return the coin that already exists instead of minting a
    // second one.
    //
    // Scoped strictly to `source === "x-bot"`. `sourceUserId` is a PER-PLATFORM
    // namespace: minidev-backend sends a minidev user id and minidev-farcaster
    // sends a Farcaster FID, so keying on its presence would (a) permanently
    // block those users from relaunching a ticker and (b) compare an FID against
    // Twitter ids, where a numeric collision is a false 409.
    //
    // Identity comes from the SERVER-resolved users.twitterUserId (looked up by
    // wallet in the revoke guard above), not from body.sourceUserId — the guard
    // defends against the caller's own misparse, so the caller must not be able
    // to void it by sending a wrong or absent id. The client value is used only
    // as a secondary match so rows written before this change are still caught.
    //
    // Best-effort by design: it cannot see a mint whose DB insert failed (see
    // dbPersisted below), and the read-then-mint window is not serialized, so it
    // is a backstop, not a guarantee. See TODOS.md for the unique-index ticket.
    const isBotLaunch = (body as any).source === "x-bot";
    const claimedAuthorId = typeof body.sourceUserId === "string" ? body.sourceUserId.trim() : "";
    const dupeAuthorIds = [...new Set([botTwitterUserId, claimedAuthorId].filter((v): v is string => !!v))];
    if (isBotLaunch && dupeAuthorIds.length > 0 && body.symbol && typeof body.symbol === "string") {
      const wantedSymbol = body.symbol.trim().toUpperCase();
      const priorLaunch = await db
        .select({
          tokenAddress: deployedTokens.tokenAddress,
          symbol: deployedTokens.symbol,
          chainId: deployedTokens.chainId,
        })
        .from(deployedTokens)
        .where(
          and(
            sql`upper(${deployedTokens.symbol}) = ${wantedSymbol}`,
            or(
              inArray(deployedTokens.sourceUserId, dupeAuthorIds),
              inArray(deployedTokens.creatorTwitterUserId, dupeAuthorIds),
            ),
            // A deactivated coin should not block the ticker forever.
            eq(deployedTokens.isActive, true),
          ),
        )
        // Newest first: if several exist, point at the most recent one.
        .orderBy(desc(deployedTokens.createdAt))
        .limit(1);
      const existing = priorLaunch[0];
      if (existing) {
        console.warn("[API v1] Duplicate launch blocked:", {
          authorIds: dupeAuthorIds,
          serverResolvedTwitterId: botTwitterUserId,
          symbol: wantedSymbol,
          existing: existing.tokenAddress,
          existingChainId: existing.chainId,
          requestedChainId: DEPLOY_CHAIN_ID,
        });
        return NextResponse.json(
          {
            error: "already_launched",
            message: `$${wantedSymbol} has already been launched for this account.`,
            tokenAddress: existing.tokenAddress,
            tokenUrl: `https://tokens.fun/coin/${existing.tokenAddress}`,
            chainId: existing.chainId ?? DEFAULT_CHAIN_ID,
            minted: false,
          },
          { status: 409 },
        );
      }
    }

    // ── Numeraire: SERVER-SIDE ALLOW-LIST, before anything irreversible ───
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
            minted: false,
          },
          { status: 400 },
        );
      }
    }

    // Create account from gas wallet private key
    const account = privateKeyToAccount(TOKENS_GAS_WALLET_PRIVATE_KEY);

    // Per-chain RPC: the registry's primary provider plus public failovers,
    // shared with the sponsored launch path (lib/launch/chainRpc.ts).
    const transport = chainTransport(DEPLOY_CHAIN_ID);
    console.log(`[API v1] RPC: ${launchChain.label} (${DEPLOY_CHAIN_ID}) primary + public fallbacks`);

    const publicClient = createPublicClient({ chain: launchChain.viemChain, transport });

    const walletClient = createWalletClient({ account, chain: launchChain.viemChain, transport });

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
          { error: "Pending transactions detected. Try again in a few minutes.", pendingCount: finalPending - finalConfirmed, minted: false },
          { status: 503 }
        );
      }
    }

    // Validate vault configuration if provided
    if (body.vault) {
      // Clanker vault limits (enforced here as 400s so buildClankerConfig never
      // throws them as an opaque 500): 1–30% of supply, lockup >= 7 days.
      if (!Number.isInteger(body.vault.percentage) || body.vault.percentage < 1 || body.vault.percentage > 30) {
        return NextResponse.json({ error: "Vault percentage must be a whole number between 1 and 30", minted: false }, { status: 400 });
      }
      if (!Number.isInteger(body.vault.lockupDays) || body.vault.lockupDays < 7) {
        return NextResponse.json({ error: "Vault lockupDays must be a whole number >= 7", minted: false }, { status: 400 });
      }
      if (body.vault.vestingDays != null && (!Number.isInteger(body.vault.vestingDays) || body.vault.vestingDays < 0)) {
        return NextResponse.json({ error: "Vault vestingDays must be a whole number >= 0", minted: false }, { status: 400 });
      }
      // Clanker's vault is single-recipient; a multi-recipient request would be
      // silently collapsed to the first (misallocating the rest). Reject it.
      if (body.vault.recipients && body.vault.recipients.length > 1) {
        return NextResponse.json(
          { error: "Multiple vault recipients are not supported on Clanker. Use a single vault recipient.", minted: false },
          { status: 400 },
        );
      }
      if (body.vault.recipient && !isAddress(body.vault.recipient, { strict: false })) {
        return NextResponse.json({ error: "Invalid vault recipient address", minted: false }, { status: 400 });
      }
    }

    // Clanker reward split: platform 50 / creator 40 / MINI-buyback 10 (of the
    // post-20%-protocol-cut pool), all delivered in WETH via the fee-conversion
    // locker. No per-token buyback slot and no referrer on the server path.
    //
    // EarnKit callers (v2.13) get platform (EarnKit's Safe) 50 / creator 40 /
    // MINI buyback 10 instead: same shares, but the Safe takes the platform slot
    // and administers every slot but the creator's. See lib/launch/clankerRewards.ts.
    if (!ADMIN_WALLET) {
      return NextResponse.json({ error: "Server wallet configuration incomplete (ADMIN_WALLET)" }, { status: 503 });
    }
    if (!BUYBACK_WALLET || !isAddress(BUYBACK_WALLET)) {
      return NextResponse.json({ error: "Server wallet configuration incomplete (BUYBACK_WALLET)" }, { status: 503 });
    }
    // Per-token buyback is dropped on Clanker (the split has no slot for it; admins
    // are editable post-deploy if it's ever wanted). Reject an explicit request.
    if (typeof body.buybackPercent === "number" && body.buybackPercent > 0) {
      return NextResponse.json(
        { error: "Per-token buyback (buybackPercent) is not supported on Clanker launches. Omit it or pass 0.", minted: false },
        { status: 400 },
      );
    }

    let rewardRecipients: ClankerRewardRecipient[];
    let platformPct: number;
    let creatorPct: number;
    let effectiveMiniPct: number;

    // The EarnKit split is Base-only: the Safe is only verified there. EarnKit launches on other
    // chains keep the default 3-way split (platform = ADMIN_WALLET).
    if (caller === "earnkit" && DEPLOY_CHAIN_ID === BASE_CHAIN_ID) {
      // EARNKIT_SAFE was already validated at the top of this handler (503 before any DB read or
      // nonce wait): present, valid and distinct from the buyback; the creator was checked above.
      rewardRecipients = buildEarnKitRewardRecipients({
        safe: EARNKIT_SAFE,
        creator: body.creatorWallet as Address,
        miniBuyback: BUYBACK_WALLET as Address,
      });
      platformPct = EARNKIT_REWARD_BPS.platform / 100;
      creatorPct = EARNKIT_REWARD_BPS.creator / 100;
      effectiveMiniPct = EARNKIT_REWARD_BPS.miniBuyback / 100;
    } else {
      const platformWallet = ADMIN_WALLET as Address;
      rewardRecipients = buildClankerRewardRecipients({
        platform: platformWallet,
        creator: body.creatorWallet as Address,
        miniBuyback: BUYBACK_WALLET as Address,
      });
      // Split percentages of the distributable (post-20%-cut) pool, for the response.
      platformPct = 50;
      creatorPct = 40;
      effectiveMiniPct = 10;
    }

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
      // Drives the per-chain fee model + hook + addresses (never hardcoded here).
      chainId: DEPLOY_CHAIN_ID,
      numeraire: numeraire.address,
      ...(ethPerNumeraireUnit !== undefined ? { ethPerNumeraireUnit } : {}),
      ...(clankerVault ? { vault: clankerVault } : {}),
      metadata: { description: body.description },
    });

    console.log(`[API v1] Deploying: ${body.name} (${body.symbol}) for ${body.creatorWallet} from IP ${clientIp}`);
    if (clankerVault) {
      console.log(`[API v1] Vesting: ${clankerVault.percentage}% supply, ${clankerVault.lockupDays}d cliff, ${clankerVault.vestingDays || 0}d vesting`);
    }

    // SINGLE attempt — deploying is NOT idempotent (each call mints a NEW token),
    // so there is no retry here. The previous `for` loop was unreachable past the
    // first iteration anyway: every catch branch returns or rethrows.
    let deployResult: { tokenAddress: Address; txHash: Hex };
    {
      try {
        console.log(`[API v1] Deploying on ${launchChain.label} (${DEPLOY_CHAIN_ID})`);
        deployResult = await deployClankerToken(clankerConfig, {
          walletClient,
          publicClient,
        });
      } catch (err) {
        const errorStr = String(err);
        if (errorStr.includes("reverted") || errorStr.includes("execution reverted")) {
          console.error("[API v1] Contract reverted:", errorStr);
          return NextResponse.json({ error: "Deployment failed", message: "Contract execution reverted. Please try again or contact support.", minted: false }, { status: 500 });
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

    const { tokenAddress, txHash: transactionHash } = deployResult;
    // Fee claims are keyed by token, not poolId — but the coin page's chart embed
    // needs the V4 pool id, so derive it on-chain from the deployed pool. Best-effort:
    // a null (RPC hiccup) just leaves the chart unavailable, never blocks the deploy.
    // Retry through propagation lag so a just-deployed token's chart resolves.
    let poolId: string | null = await readClankerPoolId(tokenAddress, DEPLOY_CHAIN_ID, {
      retries: 6,
      retryDelayMs: 1500,
    });
    // Fall back to the deterministic pool-key derivation so the column is never
    // NULL for a Clanker launch when the on-chain read lags (charts/pool lookups
    // key off it). The read stays authoritative when it succeeds.
    if (!poolId) {
      poolId = resolveTokenPoolId(
        {
          tokenAddress,
          poolHook: launchChain.poolHook,
          protocol: "clanker",
          feeType: launchChain.feeType,
        },
        numeraire.address,
      );
    }
    // Launch-time market cap in ETH (display-only) from the pool's initial price.
    const startingMarketCapEth = poolId
      ? await readStartingMarketCapEth(tokenAddress, poolId, DEPLOY_CHAIN_ID, numeraire.address)
      : null;
    // The hook actually enabled on this chain's Clanker factory.
    const hookAddress = launchChain.poolHook;
    console.log("[API v1] Token deployed at:", tokenAddress, "tx:", transactionHash, "poolId:", poolId);

    // Per-token buyback activation (Turnkey Phase 2) removed on Clanker.

    // Verify name/symbol on-chain (don't trust body)
    const publicClientForVerify = createPublicClient({ chain: launchChain.viemChain, transport });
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
        chainId: DEPLOY_CHAIN_ID,
        poolId: poolId,
        poolHook: hookAddress,
        locker: launchChain.clankerLocker,
        pairedToken: numeraire.address,
        // Chain-determined, never client-supplied: Robinhood runs the static-fee
        // hook, Base and Arbitrum the dynamic one. A wrong value here misreports
        // the coin's fees and breaks fee-claim reads.
        feeType: launchChain.feeType,
        feeConfig: launchChain.feeType === "static" ? FEE_CONFIGS.StaticBasic : FEE_CONFIGS.Dynamic3,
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
        // Forced for EarnKit — never trust body.source for this caller, so a
        // coin's recorded source always matches the reward split it actually got.
        // Conversely, a non-EarnKit caller can never claim "earnkit" for itself:
        // that value now drives the fee indexer's role mapping and the admin UI's
        // labels, so it must only ever reflect the split actually minted.
        source: caller === "earnkit" ? "earnkit" : body.source === "earnkit" ? "api" : body.source || "api",
        // Trimmed to match the duplicate guard's read (a padded id would never
        // match the row it wrote).
        sourceUserId: typeof body.sourceUserId === "string" ? body.sourceUserId.trim() || null : body.sourceUserId || null,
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
      // Echoed so a caller can verify the mint landed on the chain it asked for.
      // A version-skewed caller (new bot, old route) sees this missing and must
      // fail closed rather than announce a launch on the wrong chain.
      chainId: DEPLOY_CHAIN_ID,
      chain: launchChain.key,
      urls: {
        tokensfun: `https://tokens.fun/coin/${tokenAddress}`,
        // Per-chain explorer (new, correct for every chain).
        explorer: launchChain.explorerTokenUrl(tokenAddress as string),
        // `basescan` is part of the published contract and is read as a literal
        // field by minidev-web / minidev-farcaster publish modals. Keep emitting
        // it — dropping it turned their post-launch explorer link into
        // href={undefined}. On non-Base chains it carries that chain's explorer
        // so the link still works; prefer `explorer` in new callers.
        basescan: launchChain.explorerTokenUrl(tokenAddress as string),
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
      description:
        "Deploy a new token via Doppler Multicurve on Base (default), Robinhood, or Arbitrum",
      authentication: { type: "Bearer Token", header: "Authorization: Bearer YOUR_DEPLOY_API_KEY" },
      requiredFields: {
        name: "Token name (string, max 50 chars)",
        symbol: "Token symbol (string, max 10 chars)",
        creatorWallet: "Creator's wallet address (0x...)",
        tokenURI: "IPFS URI for token metadata (ipfs://...)",
      },
      optionalFields: {
        chainId: `Chain to launch on: ${SUPPORTED_CHAIN_IDS.join(" | ")}. Omitted or null => ${DEFAULT_CHAIN_ID} (Base). Any other value is rejected with 400.`,
        numeraire:
          "ERC20 the pool is paired against. Must be allow-listed for the launch chain; omitted => that chain's default (WETH).",
        description: "Token description",
        imageUrl: "Display image URL",
        website: "Website URL",
        twitter: "Twitter/X URL",
        telegram: "Telegram URL",
        farcaster: "Farcaster URL",
      },
      responseFields: {
        chainId: "The chain the token was actually minted on — verify it matches what you requested.",
        "urls.explorer": "Block explorer link for the launch chain (prefer this).",
        "urls.basescan": "Legacy alias of urls.explorer, kept for existing callers.",
      },
      errorStatuses: {
        400: "Validation failure (includes an unsupported chainId or a non-allow-listed numeraire). No token is minted.",
        403: "Bot launch for a wallet with no linked X account, or access revoked. No token is minted.",
        409: "already_launched — this X author already has a token with this symbol (any chain). Response carries tokenAddress + tokenUrl. No token is minted.",
        429: "Daily launch limit reached (10/wallet/rolling-24h for EarnKit-key callers, counting only EarnKit launches; otherwise the website's cumulative daily cap). EarnKit's 429 carries retry_after (ISO time + seconds) in the body and a Retry-After header.",
        502: "Deploy timed out awaiting confirmation; it MAY have succeeded. Verify on-chain before retrying — do not resubmit blindly.",
      },
    },
  });
}
