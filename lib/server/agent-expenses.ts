// Operating expenses for the agent Dashboard tab.
//
// SOURCE (per TOK-27/TOK-28): EarnKit is the ledger. An agent's operating
// expenses = its metered credit spend — model/inference (Venice), per-build
// cost, and hosting/compute — captured into EarnKit via plugin hooks and read
// back per-agent through the same internal API family we already use for
// split-info (EARNKIT_INTERNAL_URL + x-internal-secret). Runway = balance ÷
// trailing-7-day burn comes from the same place (TOK-27).
//
// This is the wiring seam — typed + fail-closed. The EarnKit metering endpoint
// is still in progress (TOK-27), so for now this returns a structural
// placeholder (0) and the Dashboard renders $0. When the endpoint is live,
// implement the fetch here and nothing else in the Dashboard changes.

export interface OperatingExpenses {
  /** Total operating expenses in USD (credit spend: model/build/host). */
  totalUsd: number | null;
  /** Optional line-item breakdown for the expenses card. */
  items: { label: string; amountUsd: number }[] | null;
}

// Structural placeholder until the EarnKit metering read is wired (TOK-27).
const PLACEHOLDER: OperatingExpenses = { totalUsd: 0, items: null };

/**
 * Fetch an agent's operating expenses, keyed by its coin (token address).
 * TODO(TOK-27): call EarnKit's per-agent metering endpoint here; keep it
 * fail-closed (return the placeholder on missing config / non-2xx / malformed).
 */
export async function getOperatingExpenses(
  _tokenAddress: string | null | undefined,
): Promise<OperatingExpenses> {
  return PLACEHOLDER;
}
