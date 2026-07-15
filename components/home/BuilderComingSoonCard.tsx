"use client";

import Link from "next/link";
import { BUILDER_LAUNCH, useCountdown, useViewerLaunchTime } from "./builderLaunch";

const GLOW = "radial-gradient(circle, var(--color-primary), transparent 70%)";
const pad = (n: number) => String(n).padStart(2, "0");

/** Featured card for the Builder agent — clicks through to /builder (password-gated
 *  early access before launch; redirects to the live agent page after genesis). */
export default function BuilderComingSoonCard() {
  const rem = useCountdown(BUILDER_LAUNCH);
  const localTime = useViewerLaunchTime(BUILDER_LAUNCH);

  const units: [string, number | undefined][] = [
    ["Days", rem?.days],
    ["Hrs", rem?.hours],
    ["Min", rem?.minutes],
    ["Sec", rem?.seconds],
  ];

  return (
    <Link href="/builder" aria-label="Builder — open (early access is password-protected until launch)" className="block w-full">
    <article
      className="group relative w-full bg-card border border-border p-6 rounded-[3rem] flex flex-col justify-between min-h-[280px] cursor-pointer overflow-hidden select-none transition-transform hover:scale-[1.01]"
    >
      {/* soft gold glow */}
      <div
        className="pointer-events-none absolute -top-24 -left-16 w-64 h-64 rounded-full opacity-20 blur-3xl"
        style={{ background: GLOW }}
      />

      <div className="relative">
        {/* Identity */}
        <div className="flex gap-4 mb-5">
          <div className="relative w-[92px] h-[92px] shrink-0 rounded-3xl overflow-hidden border border-border bg-[#0a1a3f]">
            <img src="/builder-logo.jpg" alt="Builder" className="w-full h-full object-cover" />
          </div>
          <div className="flex flex-col justify-center min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-2xl font-bold text-foreground truncate">Builder</h2>
              <span className="uppercase text-[10px] font-bold tracking-wider text-primary border border-primary/40 bg-primary/10 px-2 py-1 rounded-full">
                Coming soon
              </span>
            </div>
            <p className="text-muted-foreground text-xs mt-1 leading-snug line-clamp-2">
              An autonomous agent that discovers ideas, builds paid apps for other AI agents, and earns on
              every call — self-funding, on Base.
            </p>
          </div>
        </div>

        <hr className="border-border mb-5" />

        {/* Countdown */}
        <div className="grid grid-cols-4 gap-2 mb-1">
          {units.map(([label, v]) => (
            <div key={label} className="flex flex-col items-center rounded-2xl border border-border bg-accent/40 py-3">
              <span className="text-2xl font-bold tabular-nums text-foreground leading-none">
                {v === undefined ? "--" : pad(v)}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-1">{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Launch time in the viewer's own timezone */}
      <div className="relative text-center text-xs text-muted-foreground mt-4">
        {localTime ? (
          <>
            Launching at <span className="text-foreground font-semibold">{localTime}</span>
          </>
        ) : (
          <>Launching soon</>
        )}
      </div>
    </article>
    </Link>
  );
}
