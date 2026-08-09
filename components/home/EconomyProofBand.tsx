import type { HomeEconomyProofMetric } from "@/lib/home/economyProof";

export default function EconomyProofBand({
  metrics,
}: {
  metrics: HomeEconomyProofMetric[];
}) {
  return (
    <section className="w-full px-4 lg:px-6 mb-8">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-2 gap-2 md:grid-cols-4">
        {metrics.map((metric) => (
          <div
            key={metric.id}
            className="min-h-[104px] rounded-lg border border-border bg-background p-4"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {metric.label}
            </p>
            <p className="mt-1 text-2xl font-semibold text-foreground">
              {metric.value}
            </p>
            <p className="mt-1 text-xs leading-snug text-muted-foreground">
              {metric.note}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
