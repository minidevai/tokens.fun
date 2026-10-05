import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// Imported lazily: lib/fees/run pulls in @/db, which throws at import if DATABASE_URL is unset,
// so it must load after dotenv has populated the environment.
// Cron + backfill are the same command: the first run starts from each chain's startBlock.
async function main() {
  const { runFeeIndex } = await import("../lib/fees/run");
  const start = Date.now();
  const report = await runFeeIndex();
  console.log(`[fees] done in ${Date.now() - start}ms ${JSON.stringify(report, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
  // Exit explicitly: the open DB pool would otherwise keep the process alive, and Railway
  // keeps billing a cron that never exits (and skips the next run while it's still "running").
  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(`[fees] fatal: ${(err as Error).message}`);
  process.exit(1);
});
