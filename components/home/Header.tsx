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
                  text-4xl min-[420px]:text-5xl sm:text-6xl lg:text-7xl
                "
            >
              Tokenize everything.
            </h1>
            <p className="my-4 lg:my-5 px-1 text-sm md:text-lg text-muted-foreground">
              Describe it. Pick a market. Launch free.
            </p>
            <div className="w-full flex justify-center items-center px-4">
              <Link
                href="/create"
                className="
                  inline-flex items-center gap-2 bg-primary border border-primary text-primary-foreground font-semibold text-lg rounded-full
                  py-3 md:py-4 px-10 md:px-12
                "
              >
                Launch
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
