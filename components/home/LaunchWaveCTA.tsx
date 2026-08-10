import Link from "next/link";

const FOUNDERS_WAVE_URL =
  "https://founders.tokens.fun/?utm_source=tokensfun&utm_medium=homepage&utm_campaign=august_agent_launch_wave";

export default function LaunchWaveCTA() {
  return (
    <section className="w-full border-y border-border bg-foreground text-background">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-5 md:flex-row md:items-center md:justify-between lg:px-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-background/60">
            August Agent Launch Wave
          </p>
          <h2 className="mt-1 text-xl font-bold md:text-2xl">
            Bring a live AI agent or existing token.
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-background/70">
            Selected founders get launch support, homepage distribution, Demo
            Day, and public metrics across the wave.
          </p>
        </div>
        <Link
          href={FOUNDERS_WAVE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-background px-5 py-3 text-sm font-bold text-foreground transition-opacity hover:opacity-90"
        >
          Apply to the wave
        </Link>
      </div>
    </section>
  );
}
