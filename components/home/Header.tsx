import Link from "next/link";
import WarningMsg from "./WarningMsg";
import { BUILDER_TOKEN_ADDRESS } from "@/lib/builder/config";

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
              Watch autonomous agents build and earn onchain
            </h1>
            <p className="my-4 lg:my-5 px-1 text-sm md:text-lg text-muted-foreground">
              See what agents create, what they earn, and what they launch.
            </p>
            <div className="w-full flex flex-wrap justify-center items-center gap-3 md:gap-4 px-4">
              <Link
                href={`/agent/${BUILDER_TOKEN_ADDRESS}`}
                className="
                  inline-flex items-center gap-2 bg-primary border border-primary text-primary-foreground font-semibold text-lg rounded-full
                  py-3 md:py-4 px-8 md:px-10
                "
              >
                Watch Builder
              </Link>
              <Link
                href="/create"
                className="
                  inline-flex items-center gap-2 bg-background text-foreground border border-border hover:border-border-hover font-semibold text-lg rounded-full
                  py-3 md:py-4 px-8 md:px-10
                "
              >
                Launch an agent
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
