/**
 * Sweep Fees Now
 *
 * Swaps every launched token sitting in the buyback wallet (0x6DCe) to WETH and
 * forwards all WETH to MINI_BUYBACK_SPLITS_ADDRESS. Full reconcile (no candidate
 * restriction). Keeps the treasury ETH above the $ gas floor.
 *
 * Run with: npx tsx scripts/sweep-fees-now.ts
 */

import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  // Imported after env is loaded so the service reads the right config.
  const { sweepFeesToSplits } = await import("../lib/services/feeSweepService");

  console.log("Starting fee sweep (token -> WETH -> Splits)...");
  const result = await sweepFeesToSplits({ timeBudgetMs: 120_000 });
  console.log(JSON.stringify(result, null, 2));
  if (!result.success) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
