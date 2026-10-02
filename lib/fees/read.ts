import { sql } from "drizzle-orm";
import { db } from "@/db";

export interface UsdTotal { usd: number; unpriced: number }
type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => ((r as { rows?: Row[] }).rows ?? (r as Row[]));

export function parseUsdTotal(row: { usd?: unknown; unpriced?: unknown } | undefined): UsdTotal {
  const usd = Number(row?.usd ?? 0);
  const unpriced = Number(row?.unpriced ?? 0);
  return { usd: Number.isFinite(usd) ? usd : 0, unpriced: Number.isFinite(unpriced) ? unpriced : 0 };
}

/** Platform revenue = Clanker Platform slot, USD at earn time. */
export async function getPlatformRevenue(since?: Date): Promise<UsdTotal> {
  const r = rows(await db.execute(since
    ? sql`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_platform_revenue_daily WHERE day >= ${since.toISOString().slice(0, 10)}`
    : sql`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_platform_revenue_daily`));
  return parseUsdTotal(r[0]);
}

export async function getReferrerEarnings(recipient: string): Promise<Map<string, UsdTotal>> {
  const r = rows(await db.execute(sql`SELECT token_address, usd, unpriced FROM v_referrer_earnings_by_token WHERE recipient = ${recipient.toLowerCase()}`));
  return new Map(r.map((x) => [String(x.token_address), parseUsdTotal(x)]));
}
