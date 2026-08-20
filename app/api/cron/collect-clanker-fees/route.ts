import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, createWalletClient, http, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import {
  collectClankerRewards,
  parseHarvestedFees,
  availableClankerFees,
  claimClankerFees,
  resolveClankerFeeToken,
  collectRewardsAbi,
} from "@/lib/launch/clankerFees";
import {
  planFeeCollectionByChain,
  pickLocker,
  creditForHarvest,
} from "@/lib/launch/clankerFeeCronPlan";
import { priceNumeraireChecked } from "@/lib/launch/numerairePrice";
import { getChain } from "@/lib/chains/registry";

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
 * `lifetimeFeesWeth` is WETH-DENOMINATED wei. A non-WETH harvest is therefore
 * converted to its ETH equivalent before being added (see `creditForHarvest`) —
 * adding the raw amount would be a units bug, and dropping it, which is what
 * used to happen, made every non-WETH-paired coin report $0 revenue forever.
 * A harvest we cannot value safely is still skipped and reported as
 * `harvestedNonWethUnattributed`, never written as 0.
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
        chainId: deployedTokens.chainId,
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

    const account = privateKeyToAccount(GAS_WALLET_KEY);
    const startTime = Date.now();
    const TIME_BUDGET_MS = Number(process.env.COLLECT_TIME_BUDGET_MS) || 45_000;
    const MAX_HARVESTS = Number(process.env.CLANKER_MAX_HARVESTS_PER_RUN) || 40;

    let harvested = 0;
    let harvestFailed = 0;
    let harvestedNonWethUnattributed = 0;
    let harvestSkippedIdle = 0;
    let claimed = 0;
    let claimSkippedDust = 0;
    let claimFailed = 0;
    let claimTargets = 0;
    const unknownPairs: string[] = [];
    const errors: string[] = [];

    // One work item per chain, each planned against ITS OWN numeraires. This used
    // to run the whole fleet through Base's table, so every Robinhood token
    // resolved to an unknown pair and was skipped — and on Robinhood this cron is
    // the ONLY path that credits fees: Clanker's current locker no-ops the in-swap
    // sweep that the pre-migration locker performed.
    const work = planFeeCollectionByChain(
      tokens.filter((t) => t.tokenAddress.toLowerCase() !== MINI_ADDRESS_LC),
    );

    for (const chainWork of work) {
      if (Date.now() - startTime > TIME_BUDGET_MS) break;
      const chain = getChain(chainWork.chainId);
      const rpcUrl =
        chainWork.chainId === 8453
          ? process.env.BASE_RPC_URL ||
            (process.env.ALCHEMY_API_KEY
              ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
              : "https://base.publicnode.com")
          : chain.rpcUrl;
      const publicClient = createPublicClient({
        chain: chain.viemChain,
        transport: http(rpcUrl, { timeout: 30_000 }),
      });
      const walletClient = createWalletClient({
        account,
        chain: chain.viemChain,
        transport: http(rpcUrl, { timeout: 30_000 }),
      });
      const chainWethLc = chain.weth.toLowerCase();
      unknownPairs.push(...chainWork.unknownPairs);
      claimTargets += chainWork.targets.length;

      // ── Phase 1: harvest ACTIVE tokens on this chain ─────────────────────────
      for (const t of chainWork.tokens) {
        if (Date.now() - startTime > TIME_BUDGET_MS || harvested >= MAX_HARVESTS) break;
        if (!shouldHarvest(t)) {
          harvestSkippedIdle++;
          continue;
        }
        const token = t.tokenAddress as Address;
        try {
          const feeToken = resolveClankerFeeToken(chainWork.chainId, t.pairedToken);
          if (!feeToken) {
            harvestFailed++;
            errors.push(`harvest ${token}: unrecognised pairedToken ${t.pairedToken}`);
            continue;
          }
          // Which locker holds THIS token's positions. Clanker migrated lockers
          // on-chain and `collectRewards` reverts at the wrong one in EITHER
          // direction, so a mixed-vintage fleet has to probe: one metered eth_call
          // for post-migration coins, two for older ones.
          const locker = await pickLocker(chainWork.chainId, token, async (candidate) => {
            try {
              await publicClient.simulateContract({
                address: candidate as Address,
                abi: collectRewardsAbi,
                functionName: "collectRewards",
                args: [token],
                account,
              });
              return true;
            } catch {
              return false;
            }
          });
          if (!locker) {
            harvestFailed++;
            errors.push(`harvest ${token}: no locker on chain ${chainWork.chainId} accepts it`);
            continue;
          }
          const txHash = await collectClankerRewards(
            walletClient,
            token,
            chainWork.chainId,
            locker as Address,
          );
          const receipt = await publicClient.waitForTransactionReceipt({
            hash: txHash,
            timeout: 30_000,
          });
          const realizedThisHarvest = parseHarvestedFees(receipt, token, feeToken);
          harvested++;
          // `lifetimeFeesWeth` is WETH-DENOMINATED, so a non-WETH harvest is
          // converted to its ETH equivalent rather than dropped. Dropping it is
          // what made every non-WETH-paired coin report $0 revenue forever.
          // null means "could not value this safely" — skip the write and stay
          // counted as unattributed rather than record a wrong or zero number.
          const creditWei = await creditForHarvest({
            chainId: chainWork.chainId,
            feeToken,
            chainWethLc,
            realizedRaw: realizedThisHarvest,
            priceNumeraire: (n) => priceNumeraireChecked(n),
          });
          if (realizedThisHarvest > BigInt(0) && creditWei === null) {
            harvestedNonWethUnattributed++;
            console.log(
              `[collect-clanker-fees] Harvested ${realizedThisHarvest} raw ${feeToken} for ${token} but could not value it (not credited to lifetimeFeesWeth)`,
            );
          } else if (creditWei !== null && creditWei > BigInt(0)) {
            await db
              .update(deployedTokens)
              .set({
                lifetimeFeesWeth: sql`(COALESCE(${deployedTokens.lifetimeFeesWeth}, '0')::numeric + ${creditWei.toString()})::text`,
              })
              .where(eq(deployedTokens.tokenAddress, t.tokenAddress));
            console.log(
              `[collect-clanker-fees] Harvested ${realizedThisHarvest} wei ${feeToken} for ${token}`,
            );
          }
        } catch (err) {
          harvestFailed++;
          errors.push(
            `harvest ${token}: ${(err instanceof Error ? err.message : String(err)).slice(0, 80)}`,
          );
        }
      }

      // ── Phase 2: drain each (recipient, fee token) bucket on this chain ───────
      for (const { recipient, feeToken } of chainWork.targets) {
        if (Date.now() - startTime > TIME_BUDGET_MS) break;
        try {
          const available = await availableClankerFees(publicClient, recipient, feeToken);
          // The dust floor is WETH-wei denominated, so it applies only to this
          // chain's WETH bucket; another numeraire's raw units are a different
          // scale entirely.
          const floor = feeToken.toLowerCase() === chainWethLc ? MIN_CLAIM_WEI : BigInt(1);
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
    }

    return NextResponse.json({
      message: "Clanker fee harvest + claim complete",
      tokens: tokens.length,
      harvested,
      harvestSkippedIdle,
      harvestFailed,
      harvestedNonWethUnattributed,
      chains: work.map((w) => w.chainId),
      claimTargets,
      unknownPairedTokens: unknownPairs.length > 0 ? unknownPairs : undefined,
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
