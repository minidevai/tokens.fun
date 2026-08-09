"use client";

import type { AgentActivityData } from "@/components/coin/AgentActivityPanel";
import type { AgentDashboardData } from "@/components/coin/DashboardPanel";
import { buildAgentStartupSnapshot } from "@/lib/agent-startup/snapshot";

function metricTone(state: "positive" | "empty" | "neutral"): string {
  if (state === "positive") return "text-green-500";
  if (state === "empty") return "text-muted-foreground";
  return "text-foreground";
}

export default function AgentStartupSnapshot({
  dashboard,
  agentActivity,
  buybackConfigured,
}: {
  dashboard?: AgentDashboardData;
  agentActivity?: AgentActivityData;
  buybackConfigured: boolean;
}) {
  const snapshot = buildAgentStartupSnapshot({
    tokenFeesUsd: dashboard?.revenue.tokenFeesUsd,
    x402RevenueUsd: dashboard?.revenue.x402Usd,
    appCount: dashboard?.appCount ?? agentActivity?.appCount,
    buybackConfigured,
    latestActivityTitle: agentActivity?.activity?.[0]?.title,
    latestPublicPost: agentActivity?.publicLog?.[0]?.body,
  });

  return (
    <section className="mb-5 rounded-[2rem] border border-border bg-background p-4 md:p-5">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Agent startup snapshot
          </p>
          <h2 className="mt-1 text-xl font-semibold leading-tight text-foreground">
            {snapshot.headline}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Next catalyst: {snapshot.nextCatalyst}
          </p>
        </div>
        <div className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
          Read-only proof
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-5">
        {snapshot.metrics.map((metric) => (
          <div
            key={metric.id}
            className="min-h-[92px] rounded-2xl border border-border bg-secondary/60 p-3"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {metric.label}
            </p>
            <p className={`mt-1 text-lg font-semibold ${metricTone(metric.state)}`}>
              {metric.value}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {metric.note}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
