/**
 * Clanker LP-fee revenue → the shared revenue ledger + per-token USD column, so
 * the dashboard's platform revenue includes Clanker tokens alongside Doppler.
 *
 * Revenue is REALIZED per token by the harvest cron (`collect-clanker-fees`),
 * which reads each `collectRewards` tx's actual WETH and accumulates it into
 * `lifetimeFeesWeth`. This reader just values that per-token WETH in USD — it does
 * NOT read the FeeLocker balance, because that balance is aggregated per recipient
 * across all pools (summing it per token would double-count the shared platform +
 * MINI wallets, the P1 the review caught). Per-token realized WETH is unique to
 * each token, so per-token rows sum to the correct platform total with no overlap.
 *
 * Mirrors lib/doppler-fee-revenue.ts's write shape: `dopplerCollectedRevenueUsd`
 * (the generic per-token realized-revenue column) + the append-only ledger.
 */
import { formatEther } from "viem";
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { getEthPriceUsdForRefresh } from "@/lib/doppler-fee-revenue";
import { ensureRevenueLedger, upsertRevenueLedger, type LedgerEntry } from "@/lib/revenue-ledger";

export async function refreshClankerFeeRevenue() {
  const tokens = await db
    .select({
      id: deployedTokens.id,
      tokenAddress: deployedTokens.tokenAddress,
      name: deployedTokens.name,
      lifetimeFeesWeth: deployedTokens.lifetimeFeesWeth,
    })
    .from(deployedTokens)
    .where(and(eq(deployedTokens.isActive, true), eq(deployedTokens.protocol, "clanker")));

  if (tokens.length === 0) {
    return { mode: "clanker", updated: 0, totalTokens: 0 };
  }

  const ethPriceUsd = await getEthPriceUsdForRefresh();
  if (!(ethPriceUsd > 0)) {
    return { mode: "clanker-skipped", reason: "no ETH price", totalTokens: tokens.length };
  }

  const fetchedAt = new Date();
  const ledgerEntries: LedgerEntry[] = [];
  let updated = 0;

  for (const token of tokens) {
    try {
      // Realized WETH accumulated by the harvest cron. Integer wei string.
      const realizedWethWei = BigInt(token.lifetimeFeesWeth || "0");
      const revenueUsd = Number(formatEther(realizedWethWei)) * ethPriceUsd;

      await db
        .update(deployedTokens)
        .set({
          dopplerCollectedRevenueUsd: revenueUsd > 0 ? revenueUsd.toString() : null,
          dopplerFeeLastFetchedAt: fetchedAt,
        })
        .where(eq(deployedTokens.id, token.id));

      if (revenueUsd > 0) {
        ledgerEntries.push({ tokenAddress: token.tokenAddress, name: token.name, revenueUsd });
        updated++;
      }
    } catch (err) {
      console.error(`[clanker-fee-revenue] token ${token.tokenAddress} failed:`, err);
    }
  }

  if (ledgerEntries.length > 0) {
    try {
      await ensureRevenueLedger();
      await upsertRevenueLedger(ledgerEntries);
    } catch (err) {
      console.error("[clanker-fee-revenue] ledger upsert failed (non-fatal):", err);
    }
  }

  return { mode: "clanker", updated, totalTokens: tokens.length };
}
