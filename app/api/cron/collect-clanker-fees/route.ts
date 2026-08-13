import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, createWalletClient, http, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import {
  collectClankerRewards,
  parseHarvestedFees,
  availableClankerFees,
  claimClankerFees,
  resolveClankerFeeToken,
  planClankerClaims,
} from "@/lib/launch/clankerFees";
import { WETH_BASE } from "@/lib/launch/numeraires";

export const maxDuration = 60;

/**
 * Cron: harvest + claim Clanker LP fees.
 *
 * Two phases, because the FeeLocker aggregates per (recipient, FEE TOKEN) across
 * all pools — claiming is per-bucket, but revenue attribution must stay per-token:
 *
 *  1. HARVEST (per token): `collectRewards(token)` sweeps the pool's fees into the
 *     FeeLocker, converted into that pool's PAIRED token (not always WETH — see
 *     lib/launch/clankerFees.ts). We read the realized amount straight from the tx
 *     (ClaimedRewards + FeesSwapped), parsed against the token's own numeraire, and
 *     accumulate it into that token's `lifetimeFeesWeth` — correct per-token revenue
 *     with no aggregate double-count.
 *  2. CLAIM (per distinct recipient × fee token): `claim(recipient, feeToken)`
 *     drains each bucket to the recipient's wallet once. The MINI-buyback
 *     recipient's WETH then feeds the existing WETH→MINI→burn worker.
 *
 * `lifetimeFeesWeth` is WETH-denominated, so a non-WETH harvest is deliberately NOT
 * added to it (adding raw MINI to a WETH column is a silent units bug). Those
 * harvests are counted and reported as `harvestedNonWethUnattributed` until the
 * revenue schema carries a per-numeraire column.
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
        pairedToken: deployedTokens.pairedToken,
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
    let harvestedNonWethUnattributed = 0;
    let harvestSkippedIdle = 0;
    const errors: string[] = [];

    // Every (recipient, fee token) bucket the fleet can hold money in (cheap DB
    // read) — claiming is per-bucket, aggregated across pools, so we claim every
    // bucket with a balance even if its token was skipped for harvest.
    const claimPlan = planClankerClaims(
      tokens.filter((t) => t.tokenAddress.toLowerCase() !== MINI_ADDRESS_LC),
      8453,
    );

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
        const feeToken = resolveClankerFeeToken(8453, t.pairedToken);
        if (!feeToken) {
          // Unrecognised paired token: we do not know which bucket the fees land
          // in, so harvesting would produce an unattributable number. Surface it.
          harvestFailed++;
          errors.push(`harvest ${token}: unrecognised pairedToken ${t.pairedToken}`);
          continue;
        }
        const txHash = await collectClankerRewards(walletClient, token);
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
        const realizedThisHarvest = parseHarvestedFees(receipt, token, feeToken);
        harvested++;
        if (realizedThisHarvest > BigInt(0) && feeToken.toLowerCase() !== WETH_BASE) {
          // Non-WETH numeraire: real revenue, but not in this column's units.
          harvestedNonWethUnattributed++;
          console.log(
            `[collect-clanker-fees] Harvested ${realizedThisHarvest} raw ${feeToken} for ${token} (not credited to lifetimeFeesWeth)`,
          );
        } else if (realizedThisHarvest > BigInt(0)) {
          await db
            .update(deployedTokens)
            .set({
              lifetimeFeesWeth: sql`(COALESCE(${deployedTokens.lifetimeFeesWeth}, '0')::numeric + ${realizedThisHarvest.toString()})::text`,
            })
            .where(eq(deployedTokens.tokenAddress, t.tokenAddress));
          console.log(`[collect-clanker-fees] Harvested ${realizedThisHarvest} wei WETH for ${token}`);
        }
      } catch (err) {
        harvestFailed++;
        errors.push(`harvest ${token}: ${(err instanceof Error ? err.message : String(err)).slice(0, 80)}`);
      }
    }

    // ── Phase 2: drain each (recipient, fee token) bucket once ──────────────────
    let claimed = 0;
    let claimSkippedDust = 0;
    let claimFailed = 0;
    for (const { recipient, feeToken } of claimPlan.targets) {
      if (Date.now() - startTime > TIME_BUDGET_MS) break;
      try {
        const available = await availableClankerFees(publicClient, recipient, feeToken);
        // The dust floor is denominated in WETH wei, so it only applies to the WETH
        // bucket; another numeraire's raw units are a different scale entirely and
        // get claimed whenever there is anything there.
        const floor = feeToken.toLowerCase() === WETH_BASE ? MIN_CLAIM_WEI : BigInt(1);
        if (available < floor) {
          claimSkippedDust++;
          continue;
        }
        const txHash = await claimClankerFees(walletClient, recipient, feeToken);
        await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
        claimed++;
        console.log(`[collect-clanker-fees] Claimed ${available} raw ${feeToken} for ${recipient}`);
      } catch (err) {
        claimFailed++;
        errors.push(
          `claim ${recipient}/${feeToken}: ${(err instanceof Error ? err.message : String(err)).slice(0, 80)}`,
        );
      }
    }

    return NextResponse.json({
      message: "Clanker fee harvest + claim complete",
      tokens: tokens.length,
      harvested,
      harvestSkippedIdle,
      harvestFailed,
      harvestedNonWethUnattributed,
      claimTargets: claimPlan.targets.length,
      unknownPairedTokens: claimPlan.unknownPairs.length > 0 ? claimPlan.unknownPairs : undefined,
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
