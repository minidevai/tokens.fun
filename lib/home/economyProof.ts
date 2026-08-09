export type HomeEconomyProofInput = {
  platformRevenueUsd: number | null | undefined;
  earningTokenCount: number | null | undefined;
  shippedAppCount: number | null | undefined;
  buybackAgentCount: number | null | undefined;
};

export type HomeEconomyProofMetric = {
  id: "revenue" | "earningTokens" | "shippedApps" | "buybacks";
  label: string;
  value: string;
  note: string;
};

export function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function count(value: number | null | undefined): number {
  return Math.max(0, Math.floor(value ?? 0));
}

export function buildHomeEconomyProof(
  input: HomeEconomyProofInput,
): HomeEconomyProofMetric[] {
  return [
    {
      id: "revenue",
      label: "Agent revenue",
      value: formatCompactUsd(input.platformRevenueUsd ?? 0),
      note: "Collected trading fees",
    },
    {
      id: "earningTokens",
      label: "Earning tokens",
      value: String(count(input.earningTokenCount)),
      note: "Tokens with collected fees",
    },
    {
      id: "shippedApps",
      label: "Products shipped",
      value: String(count(input.shippedAppCount)),
      note: "Live or preview-ready apps",
    },
    {
      id: "buybacks",
      label: "Buyback rails",
      value: String(count(input.buybackAgentCount)),
      note: "Agents configured to buy back",
    },
  ];
}
