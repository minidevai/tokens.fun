import Link from "next/link";
import { FiArrowUpRight } from "react-icons/fi";
import type { TokenAppSummary } from "@/components/TokenAppsGallery";

/**
 * Agentic apps — shown on the agent page instead of an iframe preview. Each app
 * is a card; clicking it opens that app's editor (/app/[appId]).
 */
export default function AgentAppsGrid({ apps }: { apps?: TokenAppSummary[] }) {
  if (!apps || apps.length === 0) {
    return (
      <div className="rounded-[2.25rem] h-[70vh] border border-border bg-background flex items-center justify-center p-6 text-center">
        <p className="text-sm text-muted-foreground max-w-xs">
          No apps yet — your agent builds them via the Skill. They&apos;ll appear
          here once it ships one.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[2.25rem] h-[70vh] border border-border bg-background overflow-y-auto scrollbar-hide p-4 md:p-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {apps.map((app) => (
          <Link
            key={app.id}
            href={`/app/${app.id}`}
            className="group rounded-2xl border border-border bg-secondary/30 p-4 hover:border-border-hover transition-colors"
          >
            <div className="flex items-center gap-3">
              {app.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={app.imageUrl}
                  alt={app.name}
                  className="w-12 h-12 rounded-xl object-cover border border-border shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-background border border-border shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground truncate">
                  {app.name}
                </p>
                {app.minidevBuildStatus === "building" ? (
                  <span className="text-xs text-amber-500">Building…</span>
                ) : (
                  <span className="text-xs text-primary inline-flex items-center gap-0.5">
                    Open editor <FiArrowUpRight />
                  </span>
                )}
              </div>
            </div>
            {app.description && (
              <p className="text-xs text-muted-foreground mt-3 line-clamp-2">
                {app.description}
              </p>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
