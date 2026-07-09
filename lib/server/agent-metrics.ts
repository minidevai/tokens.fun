// Cross-repo agent economics that DON'T live in this repo.
//
// Runway (credit balance ÷ trailing burn), the credit-cost side of P&L, and
// total-paid-to-human are computed in tokens-agent / earnkit's metering, not
// here (see TOK-27). This helper is the single wiring point: it calls that
// internal API when configured and returns typed numbers, and otherwise
// FAILS CLOSED to all-null so the Agent Activity panel renders "—" instead of
// ever showing a fabricated number. The moment the upstream endpoint + env are
// live, real values flow through with no further code change.

const TOKENS_AGENT_INTERNAL_URL = process.env.TOKENS_AGENT_INTERNAL_URL;
const TOKENS_AGENT_INTERNAL_SECRET = process.env.TOKENS_AGENT_INTERNAL_SECRET;

export interface AgentEconomics {
  /** Days of runway left = credit balance ÷ trailing-7-day burn. */
  runwayDays: number | null;
  /** Trailing credit/build/host cost in USD — the cost side of P&L. */
  creditCostUsd: number | null;
  /** Total USD distributed to the human owner from the agent's split. */
  paidToHumanUsd: number | null;
}

const EMPTY: AgentEconomics = {
  runwayDays: null,
  creditCostUsd: null,
  paidToHumanUsd: null,
};

export function isAgentMetricsConfigured(): boolean {
  return !!(TOKENS_AGENT_INTERNAL_URL && TOKENS_AGENT_INTERNAL_SECRET);
}

/** Coerce an unknown JSON value to a finite number, else null. */
function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/**
 * Fetch an agent's runway / credit cost / paid-to-human from tokens-agent's
 * internal metering. Keyed by the agent's coin (token address). Fail-closed:
 * returns all-null when unconfigured, unreachable, non-2xx, or malformed —
 * never throws, never guesses.
 */
export async function getAgentEconomics(
  tokenAddress: string | null | undefined,
): Promise<AgentEconomics> {
  if (!tokenAddress || !isAgentMetricsConfigured()) return EMPTY;
  try {
    const res = await fetch(
      `${TOKENS_AGENT_INTERNAL_URL!.replace(/\/$/, "")}/api/internal/agent-metrics?tokenAddress=${encodeURIComponent(
        tokenAddress.toLowerCase(),
      )}`,
      {
        headers: { "x-internal-secret": TOKENS_AGENT_INTERNAL_SECRET! },
        // Agent page is ISR (revalidate 60); bound the staleness to match.
        next: { revalidate: 60 },
      },
    );
    if (!res.ok) return EMPTY;
    const data = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!data) return EMPTY;
    return {
      runwayDays: num(data.runwayDays),
      creditCostUsd: num(data.creditCostUsd),
      paidToHumanUsd: num(data.paidToHumanUsd),
    };
  } catch {
    return EMPTY;
  }
}
