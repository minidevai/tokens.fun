import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, isNotNull, isNull } from "drizzle-orm";
import { getRevenueByWallet, fetchDuneResults } from "@/lib/dune-revenue";

const DUNE_API_KEY = process.env.DUNE_API_KEY;

async function fetchDuneRows(queryId: string): Promise<Record<string, unknown>[]> {
  if (!DUNE_API_KEY) throw new Error("DUNE_API_KEY not configured");
  const res = await fetch(
    `https://api.dune.com/api/v1/query/${queryId}/results`,
    { headers: { "X-Dune-API-Key": DUNE_API_KEY } }
  );
  if (!res.ok) throw new Error(`Dune query ${queryId} failed: ${res.status}`);
  const data = await res.json();
  return data?.result?.rows ?? [];
}

/**
 * Refresh revenue for all tokens with a custom duneQueryIds + duneRevenueColumn.
 */
export async function refreshPerTokenQueries() {
  const tokens = await db
    .select({
      id: deployedTokens.id,
      tokenAddress: deployedTokens.tokenAddress,
      duneQueryIds: deployedTokens.duneQueryIds,
      duneRevenueColumn: deployedTokens.duneRevenueColumn,
    })
    .from(deployedTokens)
    .where(isNotNull(deployedTokens.duneQueryIds));

  let refreshed = 0;
  let failed = 0;

  for (const token of tokens) {
    if (!token.duneQueryIds?.length || !token.duneRevenueColumn) continue;

    try {
      let totalRevenue = 0;

      for (const queryId of token.duneQueryIds) {
        if (!/^\d+$/.test(queryId.trim())) continue;
        const rows = await fetchDuneRows(queryId.trim());
        for (const row of rows) {
          const val = Number(row[token.duneRevenueColumn]);
          if (Number.isFinite(val) && val >= 0) totalRevenue += val;
        }
      }

      await db
        .update(deployedTokens)
        .set({ duneRevenueCached: String(totalRevenue), duneLastFetchedAt: new Date() })
        .where(eq(deployedTokens.id, token.id));

      refreshed++;
    } catch (err) {
      console.error(`[dune] per-token failed ${token.tokenAddress}: ${(err as Error).message}`);
      failed++;
    }
  }

  return { refreshed, failed, total: tokens.length };
}

/**
 * Refresh revenue for all tokens WITHOUT custom queries using the master Dune query.
 */
export async function refreshMasterQuery() {
  const revenueByWallet = await getRevenueByWallet();

  const tokens = await db
    .select({ id: deployedTokens.id, tokenAdmin: deployedTokens.tokenAdmin })
    .from(deployedTokens)
    .where(isNull(deployedTokens.duneQueryIds));

  let updated = 0;
  let skipped = 0;

  for (const token of tokens) {
    if (!token.tokenAdmin) { skipped++; continue; }
    const revenue = revenueByWallet.get(token.tokenAdmin.toLowerCase());
    if (revenue && revenue > 0) {
      await db
        .update(deployedTokens)
        .set({ duneRevenueCached: String(revenue), duneLastFetchedAt: new Date() })
        .where(eq(deployedTokens.id, token.id));
      updated++;
    } else {
      skipped++;
    }
  }

  return { updated, skipped, total: tokens.length, uniqueWallets: revenueByWallet.size };
}
