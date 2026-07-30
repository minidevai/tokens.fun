"use client";

import { useState } from "react";
import { IoChevronDown } from "react-icons/io5";
import type { AgentDashboardData } from "@/components/coin/DashboardPanel";
import BuybacksHistory from "@/components/coin/BuybacksHistory";
import { fmtUsd } from "@/lib/builder/format";

/**
 * Overview section 5 — compact financials accordion. Reuses the dashboard
 * payload. "Operator distribution" replaces the old "dividend" wording. Values
 * render "—" when their source isn't wired yet (never fabricated). BuybacksHistory
 * is pinned here so buyback-enabled agents don't lose it after the tab refactor.
 */
export default function Financials({
  dashboard,
  contractAddress,
  buybackConfigured,
}: {
  dashboard?: AgentDashboardData;
  contractAddress: string;
  buybackConfigured: boolean;
}) {
  const [open, setOpen] = useState(false);

  // Sum only priced balances; if none are priced (or there are no balances),
  // the treasury value is unknown → null → fmtUsd renders "—" (not a false "$0").
  const priced = dashboard?.balances?.filter((b) => b.usd != null) ?? [];
  const treasuryUsd = priced.length
    ? priced.reduce((sum, b) => sum + (b.usd as number), 0)
    : null;

  const rows: { label: string; value: string; hint: string }[] = [
    {
      label: "BUILD trading fees",
      value: fmtUsd(dashboard?.revenue.tokenFeesUsd ?? null),
      hint: "Creator fees earned from BUILD trading.",
    },
    {
      label: "Portfolio creator fees",
      value: "—",
      hint: "Creator fees from Builder's other product tokens (none linked yet).",
    },
    {
      label: "External service revenue",
      value: fmtUsd(dashboard?.revenue.x402Usd ?? null),
      hint: "x402 / direct customer payments into Builder's split.",
    },
    {
      label: "Operating costs",
      value: fmtUsd(dashboard?.operatingExpensesUsd ?? null),
      hint: "Inference, infrastructure, APIs, contractors.",
    },
    {
      label: "Operator distributions",
      value: fmtUsd(dashboard?.paidToHumanUsd ?? null),
      hint: "Payouts from Builder to its human operator.",
    },
    {
      label: "Current treasury",
      value: fmtUsd(treasuryUsd),
      hint: "Total USD value of Builder's treasury holdings.",
    },
  ];

  return (
    <section aria-labelledby="financials-heading">
      <div className="rounded-2xl border border-border bg-background">
        <button
          id="financials-heading"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full flex items-center justify-between p-4 cursor-pointer"
        >
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Financials
          </span>
          <IoChevronDown
            className={`w-4 h-4 text-muted-foreground transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {open && (
          <div className="px-4 pb-4">
            <dl className="divide-y divide-border/60">
              {rows.map((r) => (
                <div
                  key={r.label}
                  className="flex items-center justify-between py-2.5"
                  title={r.hint}
                >
                  <dt className="text-sm text-muted-foreground">{r.label}</dt>
                  <dd className="text-sm font-medium text-foreground">
                    {r.value}
                  </dd>
                </div>
              ))}
            </dl>

            {buybackConfigured && (
              <div className="mt-4">
                <BuybacksHistory contractAddress={contractAddress} />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
