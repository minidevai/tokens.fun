/**
 * Backfill dashboard_daily_snapshots.platform_swap_fees_usd (Stream B — the
 * platform's swap fee, WETH to the treasury) for every existing snapshot day,
 * plus today. Cumulative-as-of-each-day so the dashboard's window filter works
 * immediately instead of waiting for daily history to accrue.
 *
 * The ongoing value is written by the refresh-market-data cron; this is a
 * one-off catch-up. Safe to re-run (idempotent upsert).
 *
 *   npx tsx scripts/backfill-platform-swap-fees.ts
 */
import * as dotenv from "dotenv";
dotenv.config({ path: ".env" });
import { neon } from "@neondatabase/serverless";

const WETH = "0x4200000000000000000000000000000000000006";

async function ethPriceUsd(): Promise<number> {
  try {
    const r = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
    );
    const p = Number((await r.json())?.ethereum?.usd);
    if (p > 0) return p;
  } catch {}
  const r = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot");
  return Number((await r.json())?.data?.amount) || 0;
}

async function main() {
  const treasury = (process.env.ADMIN_WALLET_ADDRESS || "").toLowerCase();
  const key = process.env.ALCHEMY_API_KEY;
  if (!treasury || !key) throw new Error("ADMIN_WALLET_ADDRESS and ALCHEMY_API_KEY required");
  const url = `https://base-mainnet.g.alchemy.com/v2/${key}`;
  const sql = neon(process.env.DATABASE_URL!);

  // All WETH inflows to the treasury, with timestamps.
  const inflows: { ts: number; weth: number }[] = [];
  let pageKey: string | undefined;
  do {
    const params: Record<string, unknown> = {
      fromBlock: "0x0", toBlock: "latest", toAddress: treasury,
      contractAddresses: [WETH], category: ["erc20"],
      withMetadata: true, excludeZeroValue: true, maxCount: "0x3e8",
    };
    if (pageKey) params.pageKey = pageKey;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "alchemy_getAssetTransfers", params: [params] }),
    });
    const json = await res.json();
    if (json.error) throw new Error(JSON.stringify(json.error));
    for (const t of json.result?.transfers ?? []) {
      inflows.push({ ts: Date.parse(t.metadata?.blockTimestamp), weth: Number(t.value) || 0 });
    }
    pageKey = json.result?.pageKey;
  } while (pageKey);

  const price = await ethPriceUsd();
  if (price <= 0) throw new Error("no ETH price");
  const totalWeth = inflows.reduce((s, i) => s + i.weth, 0);
  console.log(`Treasury WETH inflows: ${inflows.length} transfers, ${totalWeth.toFixed(4)} WETH, ETH=$${price}`);

  // Only keep recent history — enough for the dashboard's longest window (90d).
  // Older rows are cleared so we don't carry stale/irrelevant prefilled data.
  const DAYS_BACK = 100;
  await sql`ALTER TABLE dashboard_daily_snapshots ADD COLUMN IF NOT EXISTS platform_swap_fees_weth double precision`;
  const cleared = await sql`
    UPDATE dashboard_daily_snapshots SET platform_swap_fees_weth = NULL
    WHERE day < CURRENT_DATE - ${DAYS_BACK}::int AND platform_swap_fees_weth IS NOT NULL`;
  console.log(`Cleared platform_swap_fees_weth on ${cleared.length ?? 0} old rows (> ${DAYS_BACK}d).`);

  // Recent snapshot days (+ today).
  const dayRows = (await sql`
    SELECT day::text AS day FROM dashboard_daily_snapshots
    WHERE day >= CURRENT_DATE - ${DAYS_BACK}::int ORDER BY day ASC`) as { day: string }[];
  const days = new Set(dayRows.map((r) => r.day));
  const today = new Date().toISOString().slice(0, 10);
  days.add(today);

  for (const day of [...days].sort()) {
    // Cumulative WETH received through the END of `day` (UTC). Stored native;
    // the dashboard values it at the current ETH price on read.
    const cutoff = Date.parse(`${day}T23:59:59.999Z`);
    const cumWeth = inflows.filter((i) => i.ts <= cutoff).reduce((s, i) => s + i.weth, 0);
    await sql`
      INSERT INTO dashboard_daily_snapshots (day, platform_swap_fees_weth, updated_at)
      VALUES (${day}, ${cumWeth}, now())
      ON CONFLICT (day) DO UPDATE SET platform_swap_fees_weth = ${cumWeth}, updated_at = now()`;
    console.log(`  ${day}: ${cumWeth.toFixed(4)} WETH  (≈ $${(cumWeth * price).toFixed(2)} @ $${price})`);
  }
  console.log("Backfill complete.");
}

main().catch((e) => { console.error(e); process.exit(1); });
