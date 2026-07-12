// Server-side access to earnkit's internal API.
//
// Factored out of app/api/coin/[id]/split-info/route.ts so the same
// authenticated fetch can be called directly from server components (the agent
// page's Agent Activity panel) without an extra HTTP hop or Privy gate. The
// internal secret never leaves the server.

const EARNKIT_INTERNAL_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_INTERNAL_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

export function isEarnkitInternalConfigured(): boolean {
  return !!(EARNKIT_INTERNAL_URL && EARNKIT_INTERNAL_SECRET);
}

/** One recipient of a 0xSplits contract as earnkit reports it. */
export interface SplitRecipient {
  address: string;
  /** Allocation in the split's own units (see totalAllocation for the base). */
  allocation: number;
  /** Optional human label earnkit may attach (e.g. "creator", "platform"). */
  role?: string;
}

/** Shape earnkit's /api/internal/split-info returns. Fields are best-effort —
 *  treat every one as optional since it's an external service. */
export interface SplitInfo {
  recipients?: SplitRecipient[];
  totalAllocation?: number;
  distributionIncentive?: number;
  /** Distributable (undistributed) balances sitting in the split, per token. */
  balances?: Array<{ token: string; symbol?: string; amount?: string; amountUsd?: number }>;
}

/**
 * Fetch a split's on-chain config + distributable balances from earnkit.
 * Returns `{ status, data }` mirroring the upstream response, or `null` when
 * earnkit isn't configured or is unreachable (fail-closed — callers show "—").
 */
export async function fetchSplitInfo(
  splitAddress: string,
): Promise<{ status: number; data: SplitInfo } | null> {
  if (!isEarnkitInternalConfigured()) return null;
  try {
    const upstream = await fetch(
      `${EARNKIT_INTERNAL_URL!.replace(/\/$/, "")}/api/internal/split-info?splitAddress=${encodeURIComponent(
        splitAddress,
      )}`,
      {
        headers: { "x-internal-secret": EARNKIT_INTERNAL_SECRET! },
        // The agent/coin pages are ISR (revalidate 60); bound the staleness.
        next: { revalidate: 60 },
      },
    );
    const data = (await upstream.json().catch(() => ({}))) as SplitInfo;
    return { status: upstream.status, data };
  } catch {
    return null;
  }
}
