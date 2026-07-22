import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agentMetrics } from "@/db/schema";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

/**
 * Internal write endpoint for the agent-metrics read-model (TOK-27).
 *
 * The tokens-agent runtime UPSERTs its snapshot here each metering loop; the
 * coin page / agent-activity panel reads the row (it never calls the daemon).
 * The agent never gets DB creds — it just POSTs, authed with the shared
 * internal key. Financial-truth fields are stored NULL (not 0) when the agent
 * sends null/absent, so nothing is zero-faked before real tracking lands.
 *
 *   POST /api/v1/agent/metrics
 *   x-internal-api-key: <MINIDEV_INTERNAL_API_KEY>
 *   { treasuryAddress, tokenAddress?, runwayDays?, creditBurn7dAvg?, creditBalance?,
 *     treasuryUsd?, revenueUsd?, netProfitUsd?, dividendsUsd?, holdingsJson?, status? }
 */
const INTERNAL_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";
const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

type Body = {
  treasuryAddress?: string;
  tokenAddress?: string | null;
  runwayDays?: number | null;
  creditBurn7dAvg?: number | null;
  creditBalance?: number | null;
  treasuryUsd?: number | null;
  revenueUsd?: number | null;
  netProfitUsd?: number | null;
  dividendsUsd?: number | null;
  holdingsJson?: Array<{ asset: string; amount: string; usd: number | null }> | null;
  expensesJson?: {
    lifetimeUsd: number;
    trailing7dUsd: number;
    byKind: Record<string, number>;
    recent: { ts: number; kind: string; usd: number }[];
  } | null;
  status?: string | null;
};

/** Only a finite number is stored; null/undefined/Infinity → null (keeps ∞ runway
 *  and untracked financials NULL rather than a misleading 0). */
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export async function POST(request: NextRequest) {
  if (!INTERNAL_KEY || !timingSafeCompare(request.headers.get("x-internal-api-key") ?? "", INTERNAL_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const treasury = (body.treasuryAddress || "").toLowerCase();
  if (!ADDR_RE.test(treasury)) {
    return NextResponse.json({ error: "valid treasuryAddress required" }, { status: 400 });
  }
  const token = body.tokenAddress ? body.tokenAddress.toLowerCase() : null;
  if (token && !ADDR_RE.test(token)) {
    return NextResponse.json({ error: "invalid tokenAddress" }, { status: 400 });
  }

  const row = {
    treasuryAddress: treasury,
    tokenAddress: token,
    runwayDays: num(body.runwayDays),
    creditBurn7dAvg: num(body.creditBurn7dAvg),
    creditBalance: num(body.creditBalance),
    treasuryUsd: num(body.treasuryUsd),
    revenueUsd: num(body.revenueUsd),
    netProfitUsd: num(body.netProfitUsd),
    dividendsUsd: num(body.dividendsUsd),
    holdingsJson: Array.isArray(body.holdingsJson) ? body.holdingsJson : null,
    expensesJson: body.expensesJson && typeof body.expensesJson === "object" && Array.isArray(body.expensesJson.recent)
      ? body.expensesJson
      : null,
    status: typeof body.status === "string" ? body.status.slice(0, 32) : null,
    updatedAt: new Date(),
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { treasuryAddress: _pk, ...mutable } = row; // never re-set the PK
  try {
    await db
      .insert(agentMetrics)
      .values(row)
      .onConflictDoUpdate({ target: agentMetrics.treasuryAddress, set: mutable });
  } catch (err) {
    console.error("[agent/metrics] upsert failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Failed to persist metrics" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, treasuryAddress: treasury });
}

/**
 * GET /api/v1/agent/metrics?treasury=0x… — liveness read for the off-host dead-man's monitor (§9c).
 *
 * Internal-key auth (same key as POST). Returns just enough for a second-service watchdog to page on
 * silence or a treasury drain: the row's updatedAt (freshness), status, and the last treasury/runway.
 * Deliberately minimal — the full read-model is rendered by the coin page, not here.
 */
export async function GET(request: NextRequest) {
  if (!INTERNAL_KEY || !timingSafeCompare(request.headers.get("x-internal-api-key") ?? "", INTERNAL_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const treasury = (request.nextUrl.searchParams.get("treasury") || "").toLowerCase();
  if (!ADDR_RE.test(treasury)) {
    return NextResponse.json({ error: "valid ?treasury= required" }, { status: 400 });
  }
  try {
    const [row] = await db
      .select({
        treasuryAddress: agentMetrics.treasuryAddress,
        updatedAt: agentMetrics.updatedAt,
        status: agentMetrics.status,
        treasuryUsd: agentMetrics.treasuryUsd,
        runwayDays: agentMetrics.runwayDays,
      })
      .from(agentMetrics)
      .where(eq(agentMetrics.treasuryAddress, treasury))
      .limit(1);
    if (!row) return NextResponse.json({ found: false });
    return NextResponse.json({ found: true, ...row });
  } catch (err) {
    console.error("[agent/metrics] liveness read failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "read failed" }, { status: 500 });
  }
}
