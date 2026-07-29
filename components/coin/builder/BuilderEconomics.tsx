import type { AgentDashboardData } from "@/components/coin/DashboardPanel";
import { fmtUsd } from "@/lib/builder/format";

/**
 * Overview section 2 — exactly four primary metrics (no 6-10 metric scoreboard,
 * no combined unexplained total). Values come from the existing dashboard
 * payload; unavailable sources render "—"/"$0" honestly (never fabricated).
 */
export default function BuilderEconomics({
  dashboard,
}: {
  dashboard?: AgentDashboardData;
}) {
  const metrics: { label: string; value: string; note: string }[] = [
    {
      label: "External revenue",
      value: fmtUsd(dashboard?.revenue.x402Usd ?? null),
      note: "x402 / direct payments",
    },
    {
      label: "Trading fees earned",
      value: fmtUsd(dashboard?.revenue.tokenFeesUsd ?? null),
      note: "Creator fees from BUILD",
    },
    {
      label: "Products created",
      value:
        dashboard?.appCount != null ? String(dashboard.appCount) : "—",
      note: "Working products",
    },
    {
      label: "Operating costs",
      value: fmtUsd(dashboard?.operatingExpensesUsd ?? null),
      note: "Inference, infra, APIs",
    },
  ];

  return (
    <section aria-labelledby="economics-heading">
      <h2
        id="economics-heading"
        className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3"
      >
        Builder economics
      </h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 md:gap-3">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="flex flex-col rounded-2xl border border-border bg-background p-4"
          >
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {m.label}
            </span>
            <span className="mt-1 text-xl font-semibold text-foreground">
              {m.value}
            </span>
            <span className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground/70">
              {m.note}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
