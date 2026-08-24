import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens, users, referralCodes } from "@/db/schema";
import { sql, eq } from "drizzle-orm";
import { isAddress, type Address } from "viem";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { isSupportedChain } from "@/lib/chains/registry";
import { deployClankerWithGasWallet } from "@/lib/launch/gasWalletDeploy";
import { buildSponsoredTokenRow } from "@/lib/launch/buildSponsoredTokenRow";
import { assertAllowedNumeraire, defaultNumeraire } from "@/lib/launch/numeraires";
import { readClankerPoolId, readStartingMarketCapEth } from "@/lib/server/verifyClankerRecipients";
import { evaluateSponsorship } from "@/lib/launch/evaluateSponsorship";
import { sanitizeSocialUrls } from "@/lib/validation/appUrl";
import { nanoid } from "nanoid";

/**
 * Gasless (platform-sponsored) token launch from the UI.
 *
 * 🔴 MONEY SURFACE: the platform gas wallet pays for the deploy. Gated by a verified
 * Twitter (the sybil-scarce resource) + a per-Twitter cap + a global daily cap +
 * a kill switch. Identity (creator wallet + twitter) comes ONLY from the verified
 * Privy session — never from the request body. Stored deployer = the creator's
 * wallet, never the gas wallet (see buildSponsoredTokenRow).
 */
export async function POST(request: NextRequest) {
  try {
    // ── Auth: verified Privy session ──────────────────────────────────────
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const creatorWallet = verifiedUser.walletAddress.toLowerCase();
    const twitter = verifiedUser.linkedTwitter ?? null;

    // ── Parse body + resolve the target chain FIRST: the gas-wallet gate is
    //    per-chain, so the eligibility decision needs the chainId. Body parse is
    //    free (no gas), so doing it before the gate is safe. ─────────────────
    const body = await request.json();
    const chainId = Number(body.chainId);
    if (!isSupportedChain(chainId)) {
      return NextResponse.json({ error: "Unsupported chain" }, { status: 400 });
    }

    // ── Numeraire: validated HERE, before anything mints ──────────────────
    // Deploying is not idempotent and not reversible, so every rejection must
    // happen before the tx broadcasts — a post-mint 400 would leave a live coin
    // with no row pointing at it. This is also the server-side half of the create
    // form's picker: the client gate is a UX hint and proves nothing.
    // "" is the picker's initial state and means "not chosen".
    const requestedNumeraire =
      typeof body.numeraire === "string" && body.numeraire.trim() ? body.numeraire.trim() : null;
    let numeraire;
    try {
      numeraire = requestedNumeraire
        ? assertAllowedNumeraire(chainId, requestedNumeraire)
        : defaultNumeraire(chainId);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Numeraire is not allow-listed" },
        { status: 400 },
      );
    }

    // ── Gate (server-authoritative, shared with the eligibility endpoint) ──
    const decision = await evaluateSponsorship({ linkedTwitter: twitter }, chainId);

    if (!decision.eligible) {
      // gas-wallet-low is a transient infra state (503), the daily cap is 429,
      // everything else is a hard 403. The client checks eligibility first and
      // falls back to a user-signed launch, so this mainly guards direct callers.
      const status =
        decision.reason === "global-cap"
          ? 429
          : decision.reason === "gas-wallet-low"
            ? 503
            : 403;
      return NextResponse.json(
        { error: "Not eligible for a sponsored launch", reason: decision.reason },
        { status },
      );
    }
    if (!body.name || !body.symbol || typeof body.tokenURI !== "string" || !/^(ipfs|https):\/\//.test(body.tokenURI)) {
      return NextResponse.json({ error: "name, symbol and an ipfs:// or https:// tokenURI are required" }, { status: 400 });
    }
    if (String(body.symbol).length > 10 || String(body.name).length > 50) {
      return NextResponse.json({ error: "name/symbol too long" }, { status: 400 });
    }
    // URL allow-list: an attacker-controlled image URL is rendered later, so reject
    // anything but http(s) server-side (blocks javascript:/data:/file: etc.).
    if (body.imageUrl != null && !/^https?:\/\//i.test(String(body.imageUrl))) {
      return NextResponse.json({ error: "imageUrl must be an http(s) URL" }, { status: 400 });
    }

    const platformWallet = process.env.ADMIN_WALLET_ADDRESS as Address | undefined;
    const miniWallet = process.env.NEXT_PUBLIC_BUYBACK_WALLET as Address | undefined;
    if (!platformWallet || !isAddress(platformWallet) || !miniWallet || !isAddress(miniWallet)) {
      return NextResponse.json({ error: "Server wallet configuration incomplete" }, { status: 503 });
    }

    // Resolve/create the user row BEFORE the deploy, so nothing between the
    // (irreversible, gas-costing) mint and the counting-row insert can throw and
    // leave gas spent-but-uncounted. After the deploy the only remaining step is
    // the token insert; the on-chain enrichment reads below cannot throw (they
    // return null on any error).
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.walletAddress}) = ${creatorWallet}`)
      .limit(1);
    let userId: string;
    if (existing.length > 0) {
      userId = existing[0].id;
    } else {
      const created = await db
        .insert(users)
        .values({ id: `web_${nanoid(8)}`, walletAddress: creatorWallet, lastLoginAt: new Date() })
        .returning();
      userId = created[0].id;
    }

    // ── Resolve the referral SERVER-SIDE ─────────────────────────────────
    //
    // The client sends a CODE, never a wallet. This decides who receives 500 bps
    // of every future trade on the coin, and the on-chain split is immutable
    // after the mint — so a client-supplied address would be a standing invitation
    // to redirect 5% of anyone's fees.
    //
    // Lower-cased before the query: codes are stored lower-cased by
    // /api/referral/create, and a raw-cased lookup here is exactly the bug that
    // silently dropped referrals on the user-signed path.
    let referrerWallet: string | null = null;
    let referralCode: string | null = null;
    if (typeof body.referralCode === "string" && body.referralCode.trim()) {
      const normalized = body.referralCode.trim().toLowerCase();
      const found = await db
        .select({ code: referralCodes.code, walletAddress: referralCodes.walletAddress })
        .from(referralCodes)
        .where(eq(referralCodes.code, normalized))
        .limit(1);
      if (found.length > 0) {
        // Self-referral: a creator cannot pay themselves an extra 5% out of the
        // platform's slice. Compared against the PRIVY-VERIFIED wallet, not the body.
        if (found[0].walletAddress.toLowerCase() === creatorWallet) {
          console.warn("[launch/sponsored] Self-referral blocked for", creatorWallet);
        } else {
          referralCode = found[0].code;
          referrerWallet = found[0].walletAddress;
        }
      } else {
        console.warn("[launch/sponsored] Unknown referral code, ignoring:", normalized);
      }
    }

    // ── Deploy from the gas wallet (chain-aware) ──────────────────────────
    let deployResult: Awaited<ReturnType<typeof deployClankerWithGasWallet>>;
    try {
      deployResult = await deployClankerWithGasWallet({
        chainId,
        name: String(body.name),
        symbol: String(body.symbol),
        tokenURI: body.tokenURI,
        image: body.imageUrl || undefined,
        description: body.description || undefined,
        creatorWallet: creatorWallet as Address, // reward recipient + token admin
        platformWallet,
        miniWallet,
        referrerWallet,
        numeraire: numeraire.address,
      });
    } catch (err) {
      // Closes the TOCTOU window: the gas wallet can pass the eligibility check
      // then drain before this deploy. An insufficient-funds error is raised at
      // send time, BEFORE the tx broadcasts — so NO token was minted (no orphan,
      // no double-deploy). Signal gas-wallet-low so the client falls back to a
      // user-signed launch instead of getting a hard 500. Any other error is a
      // genuine failure and must NOT trigger fallback (it may have minted).
      const msg = err instanceof Error ? err.message : String(err);
      if (/insufficient funds|exceeds the balance of the account|gas required exceeds/i.test(msg)) {
        console.warn("[launch/sponsored] gas wallet insufficient at deploy; client should user-sign:", msg);
        return NextResponse.json(
          { error: "Sponsorship is temporarily unavailable — launch from your wallet.", reason: "gas-wallet-low" },
          { status: 503 },
        );
      }
      throw err;
    }

    // Best-effort on-chain reads (return null on error — never throw, never block).
    const poolId = await readClankerPoolId(deployResult.tokenAddress, chainId, { retries: 6, retryDelayMs: 1500 });
    const startingMarketCapEth = poolId
      ? await readStartingMarketCapEth(deployResult.tokenAddress, poolId, chainId, numeraire.address)
      : null;

    const row = buildSponsoredTokenRow({
      chainId,
      // Both halves or neither. The deploy above already minted the referrer's
      // 500 bps position on-chain; if the row does not carry the referral,
      // /api/referral/earnings — which reads referrer_wallet — pays nothing, and
      // the referrer holds a real position they are never shown. That split
      // between chain state and accounting is the whole bug this change fixes.
      referralCode,
      referrerWallet,
      numeraire: numeraire.address,
      userId,
      tokenAddress: deployResult.tokenAddress,
      txHash: deployResult.txHash,
      creatorWallet, // stored as deployer/admin — NOT the gas wallet
      name: String(body.name),
      symbol: String(body.symbol),
      poolId,
      rewardRecipients: deployResult.rewardRecipients.map((r) => ({
        recipient: r.recipient,
        admin: r.admin,
        bps: r.bps,
      })),
      imageUrl: body.imageUrl || null,
      description: body.description || null,
      socialMediaUrls: sanitizeSocialUrls([
        ...(body.website ? [{ platform: "website", url: body.website }] : []),
        ...(body.twitter ? [{ platform: "twitter", url: body.twitter }] : []),
        ...(body.telegram ? [{ platform: "telegram", url: body.telegram }] : []),
        ...(body.farcaster ? [{ platform: "farcaster", url: body.farcaster }] : []),
      ]),
      startingMarketCapEth,
      // Socials from the verified session ONLY.
      creatorTwitterHandle: twitter?.username ?? null,
      creatorTwitterUserId: twitter?.subject ?? null,
      creatorFarcasterFid: verifiedUser.linkedFarcaster?.fid ?? null,
      creatorFarcasterUsername: verifiedUser.linkedFarcaster?.username ?? null,
    });

    await db.insert(deployedTokens).values(row);

    return NextResponse.json({
      success: true,
      sponsored: true,
      tokenAddress: deployResult.tokenAddress,
      txHash: deployResult.txHash,
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { route: "launch-sponsored" } });
    console.error("[launch/sponsored] failed:", error);
    return NextResponse.json({ error: "Sponsored launch failed" }, { status: 500 });
  }
}
