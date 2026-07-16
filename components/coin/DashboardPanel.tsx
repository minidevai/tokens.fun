"use client";

// Dashboard tab — the agent's financials (the 3rd agent tab, alongside
// GeckoTerminal and Agent Activity). Shows revenue (trading fees + x402),
// operating expenses, P&L, runway, treasury, spend-efficiency, coin value, and
// the buyback section (when configured).
//
// Data flow (see the tickets):
//   - Trading fees: Doppler LP fees (getCachedRevenueUsd) — wired.
//   - x402 revenue: USDC into the agent's 0xSplits (getSplitRevenueUsd) — wired.
//   - Operating expenses / runway / $/credit: EarnKit per-agent credit metering
//     (TOK-27) — seam in place, renders $0 until wired.
//   - Buyback: existing BuybacksHistory (EarnKit token-buyback-status).
//   - Coin value: price service TWAP+haircut (TOK-29) — indicative.
//   - Paid to human: Turnkey payout (TOK-23).
//
// Unwired numbers render as $0 (structural), not fabricated — they become real
// the moment their source is wired.

import BuybacksHistory from "@/components/coin/BuybacksHistory";

export interface AgentDashboardData {
  revenue: { totalUsd: number; tokenFeesUsd: number; x402Usd: number };
  operatingExpensesUsd: number | null;
  expenseItems: { label: string; amountUsd: number }[] | null;
  /** revenue.total − operating expenses. */
  netPnlUsd: number | null;
  runwayDays: number | null;
  paidToHumanUsd: number | null;
  spendEfficiency: { perAppUsd: number | null; perCreditUsd: number | null };
  appCount: number;
}

/** null → "$0" (structural placeholder for not-yet-wired sources). */
function usd(n: number | null): string {
  const v = n ?? 0;
  if (!Number.isFinite(v)) return "$0";
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(2)}k`;
  return `$${v.toFixed(2)}`;
}

function Metric({
  label,
  value,
  positive,
  note,
}: {
  label: string;
  value: string;
  positive?: boolean;
  note?: string;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-background p-4">
      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span
        className={`mt-1 text-xl font-semibold ${
          positive === undefined
            ? "text-foreground"
            : positive
              ? "text-green-500"
              : "text-red-500"
        }`}
      >
        {value}
      </span>
      {note && (
        <span className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground/70">
          {note}
        </span>
      )}
    </div>
  );
}

export default function DashboardPanel({
  data,
  contractAddress,
  buybackConfigured = false,
}: {
  data: AgentDashboardData;
  contractAddress: string;
  buybackConfigured?: boolean;
}) {
  const { revenue, spendEfficiency } = data;
  const pnl = data.netPnlUsd ?? revenue.totalUsd - (data.operatingExpensesUsd ?? 0);

  return (
    <div className="h-[70vh] overflow-y-auto rounded-[2.25rem] border border-border bg-background p-5 scrollbar-hide">
      {/* Revenue */}
      <h3 className="mb-2 text-sm font-semibold text-foreground">Revenue</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric label="Token fees" value={usd(revenue.tokenFeesUsd)} />
        <Metric label="x402 revenue" value={usd(revenue.x402Usd)} />
        <Metric label="Total revenue" value={usd(revenue.totalUsd)} />
      </div>

      {/* Operating expenses + P&L */}
      <h3 className="mb-2 mt-5 text-sm font-semibold text-foreground">
        Operating expenses & P&amp;L
      </h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric label="Operating expenses" value={usd(data.operatingExpensesUsd)} />
        <Metric
          label="P&L"
          value={usd(pnl)}
          positive={pnl >= 0}
        />
        <Metric
          label="Runway"
          value={data.runwayDays == null ? "∞" : `${Math.floor(data.runwayDays)}d`}
        />
        <Metric label="Paid to human" value={usd(data.paidToHumanUsd)} />
        <Metric label="Revenue / app" value={usd(spendEfficiency.perAppUsd)} />
        <Metric label="Revenue / credit" value={usd(spendEfficiency.perCreditUsd)} />
      </div>

      {data.expenseItems && data.expenseItems.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-border p-4">
          {data.expenseItems.map((it) => (
            <div
              key={it.label}
              className="flex items-center justify-between text-sm"
            >
              <span className="text-muted-foreground">{it.label}</span>
              <span className="font-medium text-foreground">
                {usd(it.amountUsd)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Buyback — only when the agent has a buyback configured. */}
      {buybackConfigured && (
        <div className="mt-5">
          <h3 className="mb-2 text-sm font-semibold text-foreground">Buyback</h3>
          <BuybacksHistory contractAddress={contractAddress} />
        </div>
      )}
    </div>
  );
}
