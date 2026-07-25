import Link from "next/link";
import WarningMsg from "./WarningMsg";

export default function Header({
  totalVolumeLabel,
}: {
  /** Preformatted total 24h volume (e.g. "$1.2m"). Undefined below $0.01 (see
   *  app/page.tsx) so the line is simply omitted rather than showing "$0.00". */
  totalVolumeLabel?: string;
}) {
  return (
    <header className="w-full flex justify-center">
      <div className="w-full">
        <div
          className="
            relative overflow-hidden backdrop-blur-lg
            h-[47vh] flex justify-center items-center
          "
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `
              linear-gradient(to bottom, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 1) 90%),
              radial-gradient(circle, #d1d5db 1px, transparent 1px)
              `,
              backgroundSize: "100% 100%, 15px 15px",
            }}
          />

          <div className="relative z-10 mt-6 w-full text-center">
            <WarningMsg />
            <h1
              className="
                  font-instrument-serif
                  text-3xl min-[420px]:text-4xl sm:text-5xl lg:text-6xl
                "
            >
              Launch autonomous agents that earn
            </h1>
            <p className="my-4 lg:my-5 px-1 text-sm md:text-lg text-muted-foreground">
              Tokenize your AI agent. It builds apps, earns onchain, and buys
              back your token, automatically.
            </p>
            <div className="w-full flex justify-center items-center gap-4">
              {/* "Build it for me" flow is disabled — Launch now goes straight
                  to the agent form on /create. */}
              <Link
                href="/create"
                className="
                  inline-flex items-center gap-2 bg-primary border border-primary text-primary-foreground font-semibold text-lg rounded-full
                  py-3 md:py-4 px-8 md:px-10
                "
              >
                Launch
              </Link>
              {/* "Bring your agent" button removed — the single Launch button
                  above now lands directly on the agent form.
              <Link
                href="/create?mode=import"
                className="
                  inline-flex bg-background text-foreground border border-border hover:border-border-hover font-semibold text-lg rounded-full
                  py-3 md:py-4 px-8 md:px-10
                "
              >
                + Bring your agent
              </Link>
              */}
            </div>
            {/* Social proof: total 24h trading volume across launched tokens.
                page.tsx passes undefined below $0.01 so a fresh/low-activity
                deployment never shows a "$0.00" line. */}
            {totalVolumeLabel && (
              <p className="mt-6 text-sm md:text-base text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {totalVolumeLabel}
                </span>{" "}
                in 24h trading volume
              </p>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
