/**
 * Fee pipeline — single cron for the whole fee → buyback-wallet flow.
 *
 * Runs the two cron routes in order against the deployed app, so ONE Railway
 * Cron service drives everything. Reuses the tested server routes — there is no
 * on-chain logic in this script, just authenticated HTTP triggers.
 *
 * Order (each step awaits the previous):
 *   1. GET /api/cron/collect-fees — collectFees() distributes each active token's
 *      LP-fee share (TOKEN + WETH) to the buyback wallet, then sweeps the tokens
 *      it just collected to WETH.
 *   2. GET /api/cron/sweep-fees — full reconcile: swaps EVERY token held by the
 *      buyback wallet to WETH and forwards all WETH to MINI_BUYBACK_DESTINATION.
 *
 * Step 2 runs even if step 1 fails — the reconcile is independent and still
 * useful. The process exits non-zero if any step failed so Railway flags the run.
 *
 * Usage: npx tsx scripts/run-fee-pipeline.ts
 * Env:   APP_URL (deployed app base URL), CRON_SECRET
 */

import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

// The routes are internally time-budgeted (~45-60s), so cap each request a bit
// above that. Without this, a hung RPC upstream would block the cron forever.
const REQUEST_TIMEOUT_MS = 120_000;

async function triggerRoute(appUrl: string, secret: string, path: string): Promise<boolean> {
  const url = `${appUrl}${path}`;
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: controller.signal,
    });
    const body = await res.text();
    const ms = Date.now() - start;
    console.log(`[pipeline] GET ${path} -> ${res.status} in ${ms}ms\n${body}\n`);
    return res.ok;
  } catch (err) {
    const ms = Date.now() - start;
    const reason =
      err instanceof Error && err.name === "AbortError"
        ? `timed out after ${REQUEST_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.message
          : String(err);
    console.error(`[pipeline] GET ${path} -> error in ${ms}ms: ${reason}\n`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const appUrl = process.env.APP_URL?.trim().replace(/\/$/, "");
  const secret = process.env.CRON_SECRET;
  if (!appUrl) throw new Error("APP_URL not set (base URL of the deployed app, e.g. https://tokens.fun)");
  if (!secret) throw new Error("CRON_SECRET not set");

  console.log(`[pipeline] fee pipeline start -> ${appUrl}`);

  // Step 1 — collect (this route also sweeps the tokens it just collected).
  const collectOk = await triggerRoute(appUrl, secret, "/api/cron/collect-fees");
  // Step 2 — full-reconcile sweep. Runs regardless of step 1 to stage all WETH.
  const sweepOk = await triggerRoute(appUrl, secret, "/api/cron/sweep-fees");

  if (!collectOk || !sweepOk) {
    console.error(
      `[pipeline] done WITH FAILURES — collect:${collectOk ? "ok" : "FAIL"} sweep:${sweepOk ? "ok" : "FAIL"}`
    );
    process.exit(1);
  }
  console.log("[pipeline] done — collect + sweep succeeded");
}

main().catch((err) => {
  console.error(`[pipeline] fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
