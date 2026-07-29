import Link from "next/link";
import { IoCheckmarkOutline, IoArrowForward } from "react-icons/io5";
import { BUILDER_TOKEN_ADDRESS } from "@/lib/builder/config";
import {
  BUILDER_MISSION,
  upcomingMilestone,
  latestCompletedMilestone,
  canShowLaunchAction,
} from "@/lib/builder/mission";

/**
 * Homepage campaign for Builder's current mission. Shows milestone PROGRESS
 * (not a grid of zero-value metrics). Honest by construction: "Latest" is the
 * last completed milestone (never a fabricated "$LAUNCH went live" claim), and
 * "View LAUNCH" is omitted until a real live LAUNCH token is configured.
 */
export default function BuilderCampaign() {
  const mission = BUILDER_MISSION;
  const inProgress = mission.milestones.find((m) => m.status === "in_progress");
  const next = upcomingMilestone(mission);
  const latest = latestCompletedMilestone(mission);
  const builderHref = `/agent/${BUILDER_TOKEN_ADDRESS}`;

  return (
    <section className="w-full flex justify-center px-4 lg:px-6 mt-2 mb-8 lg:mb-12">
      <div className="w-full max-w-7xl rounded-3xl border border-border bg-secondary/40 p-6 md:p-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          {/* Story */}
          <div className="max-w-xl">
            <span className="inline-block text-xs font-semibold uppercase tracking-widest text-primary mb-2">
              Builder campaign
            </span>
            <h2 className="text-2xl md:text-3xl font-bold font-funnel-display text-foreground">
              Builder created Launcher
            </h2>
            <p className="mt-2 text-sm md:text-base text-muted-foreground">
              Launcher is an autonomous service that launches branded launchpads
              for ecosystems, communities, and teams.
            </p>

            {inProgress && (
              <p className="mt-4 text-sm text-muted-foreground">
                <span className="text-muted-foreground/70">Current stage: </span>
                <span className="font-medium text-foreground">
                  {inProgress.label}
                </span>
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href={builderHref}
                className="inline-flex items-center gap-2 bg-primary text-primary-foreground font-semibold rounded-full py-2.5 px-6"
              >
                View Builder <IoArrowForward className="w-4 h-4" />
              </Link>
              <Link
                href={builderHref}
                className="inline-flex items-center gap-2 border border-border hover:border-border-hover text-foreground font-semibold rounded-full py-2.5 px-6"
              >
                Trade BUILD
              </Link>
              {/* "View LAUNCH" is intentionally omitted: no live LAUNCH token /
                  route exists yet. It appears only when configured. */}
              {canShowLaunchAction(mission) && mission.launchToken && (
                <Link
                  href={`/coin/${mission.launchToken.address}`}
                  className="inline-flex items-center gap-2 border border-border hover:border-border-hover text-foreground font-semibold rounded-full py-2.5 px-6"
                >
                  View {mission.launchToken.symbol}
                </Link>
              )}
            </div>
          </div>

          {/* Progress */}
          <div className="lg:min-w-[280px]">
            <ol className="space-y-3">
              {mission.milestones.map((m) => (
                <li key={m.id} className="flex items-center gap-3">
                  <span
                    className={`flex-shrink-0 flex items-center justify-center w-5 h-5 rounded-full border ${
                      m.status === "complete"
                        ? "bg-primary border-primary text-primary-foreground"
                        : m.status === "in_progress"
                          ? "border-primary"
                          : "border-border"
                    }`}
                    aria-hidden
                  >
                    {m.status === "complete" ? (
                      <IoCheckmarkOutline className="w-3.5 h-3.5" />
                    ) : m.status === "in_progress" ? (
                      <span className="w-2 h-2 rounded-full bg-primary" />
                    ) : null}
                  </span>
                  <span
                    className={`text-sm ${
                      m.status === "pending"
                        ? "text-muted-foreground/60"
                        : "text-foreground"
                    }`}
                  >
                    {m.label}
                  </span>
                </li>
              ))}
            </ol>

            <div className="mt-4 grid grid-cols-1 gap-1 text-sm">
              {latest && (
                <p className="text-muted-foreground">
                  <span className="text-muted-foreground/70">Latest: </span>
                  <span className="text-foreground">{latest.label}</span>
                </p>
              )}
              {next && (
                <p className="text-muted-foreground">
                  <span className="text-muted-foreground/70">Next: </span>
                  <span className="text-foreground">{next.label}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
