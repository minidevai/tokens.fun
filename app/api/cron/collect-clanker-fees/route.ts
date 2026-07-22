import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, createWalletClient, http, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import {
  collectClankerRewards,
  parseHarvestedWeth,
  availableClankerWeth,
  claimClankerWeth,
} from "@/lib/launch/clankerFees";

export const maxDuration = 60;

/**
 * Cron: harvest + claim Clanker LP fees.
 *
 * Two phases, because the FeeLocker aggregates WETH per (recipient) across all
 * pools — claiming is per-recipient, but revenue attribution must stay per-token:
 *
 *  1. HARVEST (per token): `collectRewards(token)` sweeps the pool's fees into the
 *     FeeLocker (converted to WETH). We read the realized WETH straight from the tx
 *     (ClaimedRewards + FeesSwapped) and accumulate it into that token's
 *     `lifetimeFeesWeth` — correct per-token revenue with no aggregate double-count.
 *  2. CLAIM (per distinct recipient): `claim(recipient, WETH)` drains each recipient's
 *     WETH to their wallet once. The MINI-buyback recipient's WETH then feeds the
 *     existing WETH→MINI→burn worker.
 *
 * Doppler tokens are handled by /api/cron/collect-fees. Schedule: every 4 hours.
 */

const CRON_SECRET = process.env.CRON_SECRET;
const GAS_WALLET_KEY = process.env.BUYBACK_WALLET_PRIVATE_KEY as Hex;
const MINI_ADDRESS_LC = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
const MIN_CLAIM_WEI = BigInt(process.env.CLANKER_MIN_CLAIM_WEI || "1000000000000000"); // 0.001 WETH

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

export async function GET(request: NextRequest) {
  if (!CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  const auth = request.headers.get("authorization") || "";
  if (!timingSafeEqual(auth, `Bearer ${CRON_SECRET}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!GAS_WALLET_KEY) {
    return NextResponse.json({ error: "Gas wallet not configured" }, { status: 503 });
  }

  try {
    const tokens = await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        rewardRecipients: deployedTokens.rewardRecipients,
        cachedVolume24h: deployedTokens.cachedVolume24h,
        marketDataUpdatedAt: deployedTokens.marketDataUpdatedAt,
      })
      .from(deployedTokens)
      .where(and(eq(deployedTokens.isActive, true), eq(deployedTokens.protocol, "clanker")));

    if (tokens.length === 0) {
      return NextResponse.json({ message: "No active Clanker tokens", harvested: 0, claimed: 0 });
    }

    // Harvest gate: a token with fresh, ~zero 24h volume has no new fees to collect
    // (its fees were harvested when it last traded), so skip the collectRewards tx
    // and its gas. Harvest tokens with volume, or with unknown/stale market data
    // (be safe — e.g. a just-launched token with a dev-buy fee). The fee-conversion
    // locker also auto-collects on swaps, so this is a backstop, not the only path.
    const MIN_VOLUME_USD = Number(process.env.CLANKER_HARVEST_MIN_VOLUME_USD) || 1;
    const MARKET_STALE_MS = 48 * 60 * 60 * 1000;
    const shouldHarvest = (t: (typeof tokens)[number]): boolean => {
      if (t.tokenAddress.toLowerCase() === MINI_ADDRESS_LC) return false;
      // null/empty volume is UNKNOWN, not zero — must not read as negligible
      // (Number("") === 0), or we'd skip harvesting a token we have no data for.
      const vol = t.cachedVolume24h == null ? NaN : Number(t.cachedVolume24h);
      const updatedMs = t.marketDataUpdatedAt ? new Date(t.marketDataUpdatedAt).getTime() : 0;
      const fresh = updatedMs > 0 && Date.now() - updatedMs < MARKET_STALE_MS;
      // Skip only when we KNOW volume is fresh and negligible.
      return !(fresh && Number.isFinite(vol) && vol < MIN_VOLUME_USD);
    };

    const rpcUrl =
      process.env.BASE_RPC_URL ||
      (process.env.ALCHEMY_API_KEY
        ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
        : "https://base.publicnode.com");
    const account = privateKeyToAccount(GAS_WALLET_KEY);
    const publicClient = createPublicClient({ chain: base, transport: http(rpcUrl, { timeout: 30_000 }) });
    const walletClient = createWalletClient({ account, chain: base, transport: http(rpcUrl, { timeout: 30_000 }) });

    const startTime = Date.now();
    const TIME_BUDGET_MS = Number(process.env.COLLECT_TIME_BUDGET_MS) || 45_000;
    const MAX_HARVESTS = Number(process.env.CLANKER_MAX_HARVESTS_PER_RUN) || 40;

    let harvested = 0;
    let harvestFailed = 0;
    let harvestSkippedIdle = 0;
    const errors: string[] = [];

    // Distinct recipients across ALL tokens (cheap DB read) — claiming is
    // per-recipient (aggregate WETH), so we claim everyone with a balance even if
    // their token was skipped for harvest.
    const distinctRecipients = new Set<string>();
    for (const t of tokens) {
      if (t.tokenAddress.toLowerCase() === MINI_ADDRESS_LC) continue;
      for (const r of (t.rewardRecipients ?? []) as { recipient: string }[]) {
        if (r.recipient) distinctRecipients.add(r.recipient.toLowerCase());
      }
    }

    // ── Phase 1: harvest ACTIVE tokens + accumulate per-token realized WETH ──────
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (Date.now() - startTime > TIME_BUDGET_MS || harvested >= MAX_HARVESTS) break;
      if (!shouldHarvest(t)) {
        harvestSkippedIdle++;
        continue;
      }
      const token = t.tokenAddress as Address;

      try {
        const txHash = await collectClankerRewards(walletClient, token);
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
        const wethThisHarvest = parseHarvestedWeth(receipt, token);
        harvested++;
        if (wethThisHarvest > BigInt(0)) {
          await db
            .update(deployedTokens)
            .set({
              lifetimeFeesWeth: sql`(COALESCE(${deployedTokens.lifetimeFeesWeth}, '0')::numeric + ${wethThisHarvest.toString()})::text`,
            })
            .where(eq(deployedTokens.tokenAddress, t.tokenAddress));
          console.log(`[collect-clanker-fees] Harvested ${wethThisHarvest} wei WETH for ${token}`);
        }
      } catch (err) {
        harvestFailed++;
        errors.push(`harvest ${token}: ${(err instanceof Error ? err.message : String(err)).slice(0, 80)}`);
      }
    }

    // ── Phase 2: claim each distinct recipient's aggregate WETH once ─────────────
    let claimed = 0;
    let claimSkippedDust = 0;
    let claimFailed = 0;
    for (const recipientLc of distinctRecipients) {
      if (Date.now() - startTime > TIME_BUDGET_MS) break;
      const recipient = recipientLc as Address;
      try {
        const available = await availableClankerWeth(publicClient, recipient);
        if (available < MIN_CLAIM_WEI) {
          claimSkippedDust++;
          continue;
        }
        const txHash = await claimClankerWeth(walletClient, recipient);
        await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
        claimed++;
        console.log(`[collect-clanker-fees] Claimed ${available} wei WETH for ${recipient}`);
      } catch (err) {
        claimFailed++;
        errors.push(`claim ${recipient}: ${(err instanceof Error ? err.message : String(err)).slice(0, 80)}`);
      }
    }

    return NextResponse.json({
      message: "Clanker fee harvest + claim complete",
      tokens: tokens.length,
      harvested,
      harvestSkippedIdle,
      harvestFailed,
      distinctRecipients: distinctRecipients.size,
      claimed,
      claimSkippedDust,
      claimFailed,
      errors: errors.length > 0 ? errors.slice(0, 20) : undefined,
    });
  } catch (error) {
    console.error("[collect-clanker-fees] Cron error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
