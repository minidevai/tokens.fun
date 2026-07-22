/**
 * Clanker LP-fee revenue → the shared revenue ledger + per-token USD column,
 * so the dashboard's platform revenue includes Clanker tokens alongside Doppler.
 *
 * Clanker fees are all WETH (token:"Paired"). Lifetime revenue per token =
 *   already-claimed WETH (accumulated in `lifetimeFeesWeth` by the fee-claim cron)
 *   + currently-claimable WETH (FeeLocker.availableFees across the recipients)
 * valued at the live ETH price. The FeeLocker exposes no cumulative getter, hence
 * the claimed-side accumulator.
 *
 * Mirrors lib/doppler-fee-revenue.ts's write shape: it sets
 * `dopplerCollectedRevenueUsd` (the generic per-token realized-revenue column)
 * and upserts the append-only token_revenue_ledger.
 */
import { createPublicClient, http, formatEther, getAddress, type Address } from "viem";
import { base } from "viem/chains";
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { getEthPriceUsdForRefresh } from "@/lib/doppler-fee-revenue";
import { ensureRevenueLedger, upsertRevenueLedger, type LedgerEntry } from "@/lib/revenue-ledger";
import { CLANKER_BASE } from "@/lib/launch/clankerFees";

const availableFeesAbi = [
  {
    type: "function",
    name: "availableFees",
    stateMutability: "view",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
] as const;

function rpcUrl(): string {
  return (
    process.env.BASE_RPC_URL ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://base.publicnode.com")
  );
}

export async function refreshClankerFeeRevenue() {
  const tokens = await db
    .select({
      id: deployedTokens.id,
      tokenAddress: deployedTokens.tokenAddress,
      name: deployedTokens.name,
      rewardRecipients: deployedTokens.rewardRecipients,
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

  const client = createPublicClient({ chain: base, transport: http(rpcUrl(), { timeout: 20_000 }) });
  const fetchedAt = new Date();
  const ledgerEntries: LedgerEntry[] = [];
  let updated = 0;

  for (const token of tokens) {
    try {
      const recipients = (token.rewardRecipients ?? []) as { recipient: string }[];
      const distinct = Array.from(
        new Set(recipients.map((r) => r.recipient?.toLowerCase()).filter(Boolean) as string[]),
      );

      let claimableWei = BigInt(0);
      for (const recipient of distinct) {
        const amt = (await client.readContract({
          address: CLANKER_BASE.feeLocker,
          abi: availableFeesAbi,
          functionName: "availableFees",
          args: [getAddress(recipient), CLANKER_BASE.weth],
        })) as bigint;
        claimableWei += amt;
      }

      const claimedWei = BigInt(token.lifetimeFeesWeth || "0");
      const totalWei = claimedWei + claimableWei;
      const revenueUsd = Number(formatEther(totalWei)) * ethPriceUsd;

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
