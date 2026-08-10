export type StartupSnapshotInput = {
  tokenFeesUsd: number | null | undefined;
  x402RevenueUsd: number | null | undefined;
  appCount: number | null | undefined;
  buybackConfigured: boolean;
  latestActivityTitle?: string | null;
  latestPublicPost?: string | null;
};

export type StartupSnapshotMetric = {
  id: "revenue" | "tokenFees" | "x402" | "apps" | "buyback";
  label: string;
  value: string;
  note: string;
  state: "positive" | "empty" | "neutral";
};

export type StartupSnapshot = {
  totalRevenueUsd: number;
  headline: string;
  nextCatalyst: string;
  metrics: StartupSnapshotMetric[];
};

function finiteUsd(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

export function formatSnapshotUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}k`;
  return `$${value.toFixed(2)}`;
}

export function buildAgentStartupSnapshot(
  input: StartupSnapshotInput,
): StartupSnapshot {
  const tokenFeesUsd = finiteUsd(input.tokenFeesUsd);
  const x402RevenueUsd = finiteUsd(input.x402RevenueUsd);
  const totalRevenueUsd = tokenFeesUsd + x402RevenueUsd;
  const appCount = Math.max(0, Math.floor(input.appCount ?? 0));

  const nextCatalyst =
    input.latestPublicPost?.trim() ||
    input.latestActivityTitle?.trim() ||
    (appCount > 0
      ? "Watch the latest shipped app and revenue updates."
      : "First app or paid service has not shipped yet.");

  return {
    totalRevenueUsd,
    headline:
      totalRevenueUsd > 0
        ? "This agent has earned onchain revenue."
        : "Revenue rails are visible; earnings have not landed yet.",
    nextCatalyst,
    metrics: [
      {
        id: "revenue",
        label: "Total revenue",
        value: formatSnapshotUsd(totalRevenueUsd),
        note: "Token fees + x402",
        state: totalRevenueUsd > 0 ? "positive" : "empty",
      },
      {
        id: "tokenFees",
        label: "Trading fees",
        value: formatSnapshotUsd(tokenFeesUsd),
        note: "Collected LP fees",
        state: tokenFeesUsd > 0 ? "positive" : "empty",
      },
      {
        id: "x402",
        label: "Service revenue",
        value: formatSnapshotUsd(x402RevenueUsd),
        note: "x402 split income",
        state: x402RevenueUsd > 0 ? "positive" : "empty",
      },
      {
        id: "apps",
        label: "Products shipped",
        value: String(appCount),
        note: appCount === 1 ? "Attached app" : "Attached apps",
        state: appCount > 0 ? "positive" : "empty",
      },
      {
        id: "buyback",
        label: "Buyback",
        value: input.buybackConfigured ? "Configured" : "Not yet",
        note: "Token support rail",
        state: input.buybackConfigured ? "positive" : "neutral",
      },
    ],
  };
}
