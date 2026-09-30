import * as dotenv from "dotenv";
import { runFeeIndex } from "../lib/fees/run";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// Cron + backfill are the same command: the first run starts from each chain's startBlock.
async function main() {
  const start = Date.now();
  const report = await runFeeIndex();
  console.log(`[fees] done in ${Date.now() - start}ms ${JSON.stringify(report, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
  if (!report.ok) process.exit(1);
}

main().catch((err) => {
  console.error(`[fees] fatal: ${(err as Error).message}`);
  process.exit(1);
});
