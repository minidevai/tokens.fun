import * as dotenv from "dotenv";
import { neon } from "@neondatabase/serverless";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// Golden values from the read-only onchain audits of 2026-09-30.
async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  const q = neon(process.env.DATABASE_URL);
  const checks: Array<{ name: string; got: string; want: string; ok: boolean }> = [];
  const add = (name: string, got: number, want: number, tol: number) =>
    checks.push({ name, got: got.toFixed(6), want: `${want} ±${tol}`, ok: Math.abs(got - want) <= tol });

  const [mini] = await q`SELECT COALESCE(SUM(amount_raw) / 1e18, 0)::float AS weth FROM fee_events
    WHERE role = 'mini_owner' AND fee_token = '0x4200000000000000000000000000000000000006' AND chain_id = 8453 AND block_number <= 51990000`;
  add("MINI-pool WETH fees to block 51.99M", Number(mini.weth), 31.117, 0.01);

  const [recon] = await q`SELECT COUNT(*) FILTER (WHERE NOT ok)::int AS bad, COUNT(*)::int AS n FROM (
    SELECT DISTINCT ON (chain_id, fee_owner, fee_token) ok FROM fee_reconciliation_runs
    ORDER BY chain_id, fee_owner, fee_token, run_at DESC) latest`;
  add("latest reconciliation mismatches (per owner/token)", Number(recon.bad), 0, 0);
  add("reconciled owner/token pairs (must be > 0)", Number(recon.n) > 0 ? 1 : 0, 1, 0);

  const [slots] = await q`SELECT COUNT(*)::int AS n FROM fee_events WHERE protocol = 'clanker' AND role NOT IN ('platform','creator','mini_buyback','referrer','mini_owner')`;
  add("clanker rows with unexpected role", Number(slots.n), 0, 0);

  const [plat] = await q`SELECT COALESCE(SUM(usd), 0)::float AS usd, COALESCE(SUM(unpriced), 0)::int AS unpriced FROM v_platform_revenue_daily`;
  console.log(`Platform revenue (all-time, earn-time USD): $${Number(plat.usd).toFixed(2)} (${plat.unpriced} unpriced events)`);

  // Cursor staleness: an indexer that stopped advancing reads as "no new revenue", not as an error.
  const cursors = await q`SELECT chain_id, stream, last_block::text AS last_block,
      EXTRACT(EPOCH FROM (now() - updated_at))::int AS age_s
    FROM fee_index_cursor ORDER BY chain_id, stream`;
  console.table(cursors.map((c) => ({ chain_id: c.chain_id, stream: c.stream, last_block: c.last_block,
    age: `${Math.floor(Number(c.age_s) / 3600)}h ${Math.floor((Number(c.age_s) % 3600) / 60)}m` })));

  console.table(checks);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
