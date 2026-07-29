import { IoCheckmarkOutline } from "react-icons/io5";
import {
  BUILDER_MISSION,
  upcomingMilestone,
  latestCompletedMilestone,
  canShowLaunchAction,
} from "@/lib/builder/mission";
import { TradeBuildButton, ShareButton } from "./BuilderActions";
import type { BuilderTokenInfo } from "./BuilderActions";

/** Overview section 1 — Builder's current mission (Builder → Launcher). */
export default function CurrentMission({
  tokenInfo,
}: {
  tokenInfo: BuilderTokenInfo;
}) {
  const mission = BUILDER_MISSION;
  const latest = latestCompletedMilestone(mission);
  const next = upcomingMilestone(mission);

  return (
    <section aria-labelledby="mission-heading">
      <h2
        id="mission-heading"
        className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3"
      >
        Current mission
      </h2>
      <div className="rounded-2xl border border-border bg-background p-5 md:p-6">
        <h3 className="text-xl md:text-2xl font-bold text-foreground">
          {mission.title}
        </h3>
        <p className="mt-2 text-sm md:text-base text-muted-foreground">
          {mission.description}
        </p>

        <ol className="mt-5 space-y-2.5">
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
              <span className="sr-only">
                {m.status === "complete"
                  ? "complete"
                  : m.status === "in_progress"
                    ? "in progress"
                    : "pending"}
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-5 grid gap-1 text-sm">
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

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <TradeBuildButton tokenInfo={tokenInfo} />
          <ShareButton />
          {/* "View LAUNCH" is intentionally omitted: no live LAUNCH token/route
              exists yet (canShowLaunchAction === false). No dead links. */}
          {canShowLaunchAction(mission) && mission.launchToken && (
            <a
              href={`/coin/${mission.launchToken.address}`}
              className="inline-flex items-center gap-2 border border-border hover:border-border-hover text-foreground font-semibold rounded-full py-2.5 px-5"
            >
              View {mission.launchToken.symbol}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
