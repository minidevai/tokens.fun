/**
 * Manual: collect LP fees for every active token, then sweep.
 *
 *   1. COLLECT — collectFees(poolId) on each token's pool hook, signed by the
 *      buyback wallet (0x6DCe) — the same wallet the admin page uses to claim.
 *   2. SWEEP — swap the buyback wallet's collected tokens to WETH and forward
 *      all WETH to MINI_BUYBACK_DESTINATION.
 *
 * Talks to Base directly — no server or APP_URL needed, unlike the HTTP trigger
 * scripts. This is the hands-on counterpart to `npm run cron:fee-pipeline`, which
 * runs these same two steps and then the buyback.
 *
 * Run: npx tsx scripts/collect-and-sweep.ts
 * Env: DATABASE_URL, ALCHEMY_API_KEY|BASE_RPC_URL, BUYBACK_WALLET_PRIVATE_KEY,
 *      MINI_BUYBACK_DESTINATION
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  // Imported after env is loaded so the services read the right config.
  const { collectAllFees } = await import("../lib/services/feeCollectService");
  const { sweepFeesToSplits } = await import("../lib/services/feeSweepService");

  await collectAllFees();

  console.log("\n[sweep] token -> WETH -> MINI_BUYBACK_DESTINATION ...");
  const result = await sweepFeesToSplits({ timeBudgetMs: 120_000 });
  console.log("[sweep]", JSON.stringify(result, null, 2));
  // Exit explicitly: open DB/RPC handles would otherwise keep the cron alive (billed, and the next run skipped).
  process.exit(result.success ? 0 : 1);
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
