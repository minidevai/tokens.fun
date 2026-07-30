import { BUILDER_PORTFOLIO } from "@/lib/builder/portfolio";

/**
 * Overview section 4 — Builder's public résumé of products (Launcher first).
 * Honest by construction: no fabricated revenue/customers; a product with no
 * live route shows non-clickable "Service coming soon" (never a dead link), and
 * "View {SYMBOL}" appears only when a real token route is configured.
 */
export default function BuiltByBuilder() {
  return (
    <section aria-labelledby="portfolio-heading">
      <h2
        id="portfolio-heading"
        className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3"
      >
        Built by Builder
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {BUILDER_PORTFOLIO.map((p) => (
          <div
            key={p.id}
            className="flex flex-col rounded-2xl border border-border bg-background p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-semibold text-foreground">
                {p.name}
              </h3>
              <span className="flex-shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground border border-border rounded-full px-2 py-0.5">
                {p.status}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground break-words">
              {p.description}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              {p.tokenHref && p.tokenSymbol ? (
                <a
                  href={p.tokenHref}
                  className="font-semibold text-primary hover:underline"
                >
                  View {p.tokenSymbol}
                </a>
              ) : null}
              {p.serviceHref ? (
                <a
                  href={p.serviceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-primary hover:underline"
                >
                  Open service
                </a>
              ) : (
                <span className="text-muted-foreground/60">
                  Service coming soon
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
