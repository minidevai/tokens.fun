import Link from "next/link";
import WarningMsg from "./WarningMsg";

export default function Header() {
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
              {/* Launch → the "build it for me" path (default /create flow).
                  Temporarily locked: render a disabled, non-clickable button
                  instead of a Link so the path can't be entered yet. */}
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="
                  inline-flex items-center gap-2 bg-primary border border-primary text-primary-foreground font-semibold text-lg rounded-full
                  py-3 md:py-4 px-8 md:px-10
                  opacity-50 cursor-not-allowed pointer-events-none
                "
              >
                Launch
              </button>
              {/* Add my app → the "I already have one" path. /create?mode=import
                  is the existing query param Main wired up; using it so Header
                  stays a server component (no router/onClick needed). */}
              <Link
                href="/create?mode=import"
                className="
                  inline-flex bg-background text-foreground border border-border hover:border-border-hover font-semibold text-lg rounded-full
                  py-3 md:py-4 px-8 md:px-10
                "
              >
                + Bring your agent
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
