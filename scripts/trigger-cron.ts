/**
 * Trigger a cron-authenticated API route from an external scheduler (Railway Cron).
 *
 * Fires an authenticated GET at a route on the deployed app, reusing the exact
 * server-side logic (collect / sweep) instead of duplicating on-chain code here.
 *
 * Usage:
 *   npx tsx scripts/trigger-cron.ts /api/cron/collect-fees
 *   npx tsx scripts/trigger-cron.ts /api/cron/sweep-fees
 *
 * Env:
 *   APP_URL      Base URL of the deployed app, e.g. https://tokens.fun (no trailing slash needed)
 *   CRON_SECRET  Shared bearer token the target routes check
 */

import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const path = process.argv[2];
  if (!path || !path.startsWith("/")) {
    throw new Error("Usage: npx tsx scripts/trigger-cron.ts <route-path e.g. /api/cron/sweep-fees>");
  }

  const appUrl = process.env.APP_URL?.trim().replace(/\/$/, "");
  const secret = process.env.CRON_SECRET;
  if (!appUrl) throw new Error("APP_URL not set (base URL of the deployed app)");
  if (!secret) throw new Error("CRON_SECRET not set");

  const url = `${appUrl}${path}`;
  const start = Date.now();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const body = await res.text();
  const ms = Date.now() - start;

  console.log(`[cron] GET ${path} -> ${res.status} in ${ms}ms\n${body}`);
  if (!res.ok) process.exit(1);
}

main().catch((err) => {
  console.error(`[cron] fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
