import * as dotenv from "dotenv";
import { refreshRevenue } from "../lib/revenue-refresh";

dotenv.config({ path: ".env" });

async function main() {
  const start = Date.now();
  const revenue = await refreshRevenue();
  const ms = Date.now() - start;

  console.log(`[revenue] refresh done in ${ms}ms | doppler-fees: ${JSON.stringify(revenue)}`);
}

main().catch((err) => {
  console.error(`[revenue] fatal: ${(err as Error).message}`);
  process.exit(1);
});
