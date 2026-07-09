/**
 * Token revenue ledger — an append-only record of each token's realized
 * Doppler (LP-fee) revenue in USD, keyed by token address.
 *
 * Platform revenue was historically summed live over `deployed_tokens`, so
 * hard-deleting a token erased its earned revenue from every total. The ledger
 * decouples revenue from the mutable token catalog: the revenue cron upserts
 * each token's cumulative revenue here, and deleting the token row leaves the
 * ledger untouched. To genuinely drop a spam/test token from totals, set its
 * `excluded` flag (the cron never resets it).
 *
 * Lives in the shared DATABASE_URL DB; the dashboard reads the same table.
 */
import { db } from "@/db";
import { sql } from "drizzle-orm";

const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

export async function ensureRevenueLedger(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS token_revenue_ledger (
      token_address text PRIMARY KEY,
      name text,
      doppler_revenue_usd numeric NOT NULL DEFAULT 0,
      excluded boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
}

export type LedgerEntry = {
  tokenAddress: string;
  name: string | null;
  revenueUsd: number;
};

/**
 * Upsert each token's cumulative revenue by address. `excluded` is deliberately
 * NOT in the update set, so a manual exclusion survives every cron run.
 */
export async function upsertRevenueLedger(entries: LedgerEntry[]): Promise<void> {
  for (const e of entries) {
    await db.execute(sql`
      INSERT INTO token_revenue_ledger (token_address, name, doppler_revenue_usd, updated_at)
      VALUES (${e.tokenAddress.toLowerCase()}, ${e.name}, ${e.revenueUsd}, now())
      ON CONFLICT (token_address) DO UPDATE SET
        doppler_revenue_usd = EXCLUDED.doppler_revenue_usd,
        name = EXCLUDED.name,
        updated_at = now()`);
  }
}

/**
 * Platform revenue = sum of every non-MINI, non-excluded token's realized
 * Doppler revenue. Survives token deletion.
 *
 * Returns null when the ledger is unusable — table missing OR not yet populated
 * (zero rows) — so callers fall back to the legacy live sum and nothing changes
 * until the ledger is seeded. Never returns a spurious $0.
 */
export async function sumLedgerRevenueUsd(): Promise<number | null> {
  try {
    const res = await db.execute(sql`
      SELECT COUNT(*)::int AS n,
        COALESCE(SUM(CASE WHEN NOT excluded AND lower(token_address) <> ${MINI_TOKEN_ADDRESS}
          THEN doppler_revenue_usd ELSE 0 END), 0) AS total
      FROM token_revenue_ledger`);
    const row = res.rows?.[0] as { n: number; total: string | number } | undefined;
    if (!row || Number(row.n) === 0) return null; // empty → fall back to legacy
    return Number(row.total ?? 0) || 0;
  } catch {
    return null; // table missing → fall back to legacy
  }
}
