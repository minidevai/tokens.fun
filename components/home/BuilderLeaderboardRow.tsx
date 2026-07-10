"use client";

import { BUILDER_LAUNCH, useCountdown, useViewerLaunchTime } from "./builderLaunch";

const pad = (n: number) => String(n).padStart(2, "0");

/** A pinned "coming soon" leaderboard row for the Builder agent — matches the 7-column table, not clickable. */
export default function BuilderLeaderboardRow() {
  const rem = useCountdown(BUILDER_LAUNCH);
  const localTime = useViewerLaunchTime(BUILDER_LAUNCH);

  const countdown =
    rem === null
      ? "Launching soon"
      : rem.done
        ? "Live now"
        : `${rem.days}d ${pad(rem.hours)}h ${pad(rem.minutes)}m ${pad(rem.seconds)}s`;

  return (
    <tr className="border-b border-border select-none bg-primary/[0.06]">
      {/* rank slot — subtle status dot (no rank yet) */}
      <td className="py-4">
        <div className="flex justify-center items-center">
          <span className="w-2 h-2 rounded-full bg-primary" aria-hidden />
        </div>
      </td>

      {/* identity — spans Startup + Builder columns, avatar aligned with the other rows */}
      <td className="py-4 truncate" colSpan={2}>
        <div className="flex items-center gap-3">
          <img
            src="/builder-logo.jpg"
            alt="Builder"
            className="w-10 h-10 rounded-full shrink-0 object-cover border border-border/50 bg-[#0a1a3f]"
          />
          <div className="truncate">
            <div className="font-bold text-sm truncate flex items-center gap-2">
              Builder
              <span className="uppercase text-[9px] font-bold tracking-wider text-primary border border-primary/40 bg-primary/10 px-1.5 py-0.5 rounded-full">
                Coming soon
              </span>
            </div>
            <div className="text-xs text-subtle-foreground truncate">
              {localTime ? <>Launching at {localTime}</> : <>Autonomous agent · launching soon</>}
            </div>
          </div>
        </div>
      </td>

      {/* countdown — spans the four stat columns */}
      <td className="py-4 text-right pr-1" colSpan={4}>
        <span className="font-mono text-sm tabular-nums text-primary">{countdown}</span>
      </td>
    </tr>
  );
}
