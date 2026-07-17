// Operating expenses for the agent Dashboard tab.
//
// SOURCE: the agent's own USD expense ledger (inference/build/gas/x402/service), pushed into
// agent_metrics.expenses_json by the agent's metrics snapshot loop (POST /api/v1/agent/metrics). We read
// the latest snapshot for the coin and surface the breakdown + a recent spend log. Fail-closed: any
// missing/malformed data → placeholder (Dashboard renders blank, never a misleading number).

import { db } from "@/db";
import { agentMetrics } from "@/db/schema";
import { eq } from "drizzle-orm";

/** Runway (days) + cumulative dividends paid to the human — from the SAME agent_metrics row the
 *  sidecar writes (the internal-endpoint source was unconfigured in prod → ∞ runway / $0 paid). */
export interface AgentEconomicsFromMetrics {
  runwayDays: number | null;
  paidToHumanUsd: number | null;
  /** The agent's treasury wallet address (for the dashboard Treasury header). */
  treasuryAddress: string | null;
  /** Per-rail treasury balances (USDC/WETH/COIN + float/Venice/gas) for the Treasury section. */
  balances: Array<{ asset: string; amount: string; usd: number | null }> | null;
}

export async function getAgentEconomicsFromMetrics(
  tokenAddress: string | null | undefined,
): Promise<AgentEconomicsFromMetrics> {
  const EMPTY: AgentEconomicsFromMetrics = {
    runwayDays: null,
    paidToHumanUsd: null,
    treasuryAddress: null,
    balances: null,
  };
  if (!tokenAddress) return EMPTY;
  try {
    const rows = await db
      .select({
        runwayDays: agentMetrics.runwayDays,
        dividendsUsd: agentMetrics.dividendsUsd,
        treasuryAddress: agentMetrics.treasuryAddress,
        holdingsJson: agentMetrics.holdingsJson,
      })
      .from(agentMetrics)
      .where(eq(agentMetrics.tokenAddress, tokenAddress.toLowerCase()))
      .limit(1);
    const r = rows[0];
    return {
      runwayDays: typeof r?.runwayDays === "number" ? r.runwayDays : null,
      paidToHumanUsd: typeof r?.dividendsUsd === "number" ? r.dividendsUsd : null,
      treasuryAddress: r?.treasuryAddress ?? null,
      balances: Array.isArray(r?.holdingsJson) ? r.holdingsJson : null,
    };
  } catch (err) {
    console.error("[agent-economics] read failed:", err instanceof Error ? err.message : err);
    return EMPTY;
  }
}

export interface OperatingExpenses {
  /** Total operating expenses in USD (lifetime spend: inference/build/gas/x402/service). */
  totalUsd: number | null;
  /** Trailing-7-day spend, USD. */
  trailing7dUsd: number | null;
  /** Line-item breakdown for the expenses card (by spend category). */
  items: { label: string; amountUsd: number }[] | null;
  /** Recent spend log — where the money went, newest first. */
  recent: { ts: number; kind: string; usd: number }[] | null;
}

const PLACEHOLDER: OperatingExpenses = { totalUsd: null, trailing7dUsd: null, items: null, recent: null };

// Human labels for the ledger kinds.
const KIND_LABEL: Record<string, string> = {
  inference: "Inference (Venice)",
  build: "App builds",
  gas: "On-chain gas",
  x402: "x402 payments",
  service: "Paid services",
  other: "Other",
};

/**
 * Fetch an agent's operating expenses, keyed by its coin (token address). Reads the latest metrics
 * snapshot's expenses_json. Fail-closed: returns the placeholder on missing config / no row / malformed.
 */
export async function getOperatingExpenses(
  tokenAddress: string | null | undefined,
): Promise<OperatingExpenses> {
  if (!tokenAddress) return PLACEHOLDER;
  try {
    const rows = await db
      .select({ expensesJson: agentMetrics.expensesJson })
      .from(agentMetrics)
      .where(eq(agentMetrics.tokenAddress, tokenAddress.toLowerCase()))
      .limit(1);
    const e = rows[0]?.expensesJson;
    if (!e || typeof e.lifetimeUsd !== "number") return PLACEHOLDER;
    const items = Object.entries(e.byKind ?? {})
      .filter(([, usd]) => typeof usd === "number" && usd > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([kind, usd]) => ({ label: KIND_LABEL[kind] ?? kind, amountUsd: usd }));
    return {
      totalUsd: e.lifetimeUsd,
      trailing7dUsd: typeof e.trailing7dUsd === "number" ? e.trailing7dUsd : null,
      items: items.length ? items : null,
      recent: Array.isArray(e.recent) ? e.recent.slice(0, 20) : null,
    };
  } catch (err) {
    console.error("[agent-expenses] read failed:", err instanceof Error ? err.message : err);
    return PLACEHOLDER;
  }
}
