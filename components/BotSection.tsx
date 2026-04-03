"use client";

import { Check } from "lucide-react";

export default function BotSection() {
  const gates = [
    "Account age ≥ 7 days",
    "Followers ≥ 5",
    "Wallet linked on tokens.fun",
    "≥ 3 Base transactions",
    "Limit: 2 tokens/day",
  ];

  return (
    <div className="text-text font-title">
      {/* --- Hero Section --- */}
      <section className="py-16 md:py-24 border-b border-border">
        <div className="max-w-5xl mx-auto px-4">
          <div className="flex items-center gap-2 mb-8">
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-widest text-text-subtle">
              The X Bot
            </span>
          </div>
          <h1 className="text-5xl md:text-7xl leading-[1.05] tracking-tight mb-12 font-instrument-serif">
            Post to launch. <br />
            <span className="text-text-subtle">AI builds the rest.</span>
          </h1>
          <p className="text-lg text-text-muted max-w-2xl leading-relaxed">
            The tokens.fun X bot lets anyone launch a token on Base directly
            from a tweet. Mention the bot, describe what you want, and it
            handles the rest — parsing your intent, deploying the token, and
            replying with a live link. No forms, no dashboards. You can be as
            vague or as specific as you want; the bot figures it out.
          </p>
        </div>
      </section>

      {/* --- Dual Flow Timeline --- */}
      <section className="py-20 md:py-32 border-b border-border bg-bg-secondary/20">
        <div className="max-w-6xl mx-auto px-4">
          <div className="mb-16 text-center">
            <h2 className="font-instrument-serif text-4xl md:text-5xl mb-4">
              Choose Your Flow
            </h2>
            <p className="text-text-muted">
              The bot adapts based on whether you include a URL or just an idea.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 relative">
            {/* Vertical Divider (Desktop Only) */}
            <div className="hidden lg:block absolute left-1/2 top-0 bottom-0 w-px bg-border -translate-x-1/2" />

            {/* FLOW A: BUILD NEW */}
            <div className="space-y-12">
              <div className="flex items-center gap-4 mb-2">
                <span className="text-xs font-black uppercase tracking-widest text-text-subtle px-2 py-0.5 rounded bg-bg-secondary border border-border">
                  Flow A
                </span>
                <h3 className="text-2xl font-bold">Bot builds the app</h3>
              </div>

              <div className="relative pl-8 space-y-10 border-l-2 border-primary/20 ml-6">
                <TimelineStep
                  num="01"
                  title="Mention @tokensfunbot"
                  body="Send a tweet or reply to an existing one with your idea. No URL included."
                />
                <TimelineStep
                  num="02"
                  title="Claude AI Parsing"
                  body="Claude extracts the token name, symbol ($TICKER), and description from your text/images."
                />
                <TimelineStep
                  num="03"
                  title="Minidev Generation"
                  body="A custom fullstack app by minidev is automatically generated and deployed for your token idea."
                  //   active
                />
                <TimelineStep
                  num="04"
                  title="Live in Minutes"
                  body="The bot polls the build status and replies with a custom launchpad link once ready."
                />
              </div>

              <div>
                <div className="bg-bg border border-border p-6 rounded-[2rem] mt-8">
                  <span className="text-xs font-bold text-text-subtle uppercase block mb-4">
                    Ideal Mention
                  </span>
                  <div className="p-4 rounded-xl bg-bg-secondary border border-border italic text-sm text-text-muted mb-4">
                    "@tokensfunbot launch $VIBE — good vibes token for the
                    community, built for people who just want to feel good
                    on-chain"
                  </div>

                  <span className="text-xs font-bold text-text-subtle uppercase block mb-4">
                    Bot Reply
                  </span>
                  <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-sm text-text-muted">
                    Vibes Token is live — A community token for people who want
                    to feel good on-chain.
                    <br />
                    <br />
                    $VIBE — built by @yourhandle
                    <br />
                    <br />
                    <span className="underline">
                      https://launchpad-82.minidev.fun/
                    </span>
                  </div>
                </div>

                <p className="px-2 mt-4 text-xs text-text-subtle">
                  You don't need to follow this format exactly. These all work
                  too: <br />•{" "}
                  <span className="italic">
                    "@tokensfunbot gm make me a moon token"
                  </span>{" "}
                  <br />•{" "}
                  <span className="italic">
                    "@tokensfunbot pepe needs a coin (replying to a tweet)"
                  </span>{" "}
                  <br />•{" "}
                  <span className="italic">
                    "@tokensfunbot $CAT token for cat people (with an image
                    attached)"
                  </span>
                </p>
              </div>
            </div>

            {/* FLOW B: TOKENIZE EXISTING */}
            <div className="space-y-12">
              <div className="flex items-center gap-4 mb-2">
                <span className="text-xs font-black uppercase tracking-widest text-text-subtle px-2 py-0.5 rounded bg-bg-secondary border border-border">
                  Flow B
                </span>
                <h3 className="text-2xl font-bold">Tokenize an existing app</h3>
              </div>

              <div className="relative pl-8 space-y-10 border-l-2 border-border ml-6">
                <TimelineStep
                  num="01"
                  title="Include a URL"
                  body="Mention the bot and include a link to an existing website or project you want to tokenize."
                />
                <TimelineStep
                  num="02"
                  title="App Extraction"
                  body="Claude identifies the target URL and wraps the token mechanics around your existing site."
                />
                <TimelineStep
                  num="03"
                  title="Direct Deployment"
                  body="The token is deployed immediately on Base with the external URL linked."
                  //   active
                />
                <TimelineStep
                  num="04"
                  title="Instant Reply"
                  body="The bot replies within seconds with a live link to your token on the existing app."
                />
              </div>

              <div>
                <div className="bg-bg border border-border p-6 rounded-[2rem] mt-8">
                  <span className="text-xs font-bold text-text-subtle uppercase block mb-4">
                    Ideal Mention
                  </span>
                  <div className="p-4 rounded-xl bg-bg-secondary border border-border italic text-sm text-text-muted mb-4">
                    "@tokensfunbot tokenize $MINI — tokens.fun deserves a token
                    https://tokens.fun"
                  </div>

                  <span className="text-xs font-bold text-text-subtle uppercase block mb-4">
                    Bot Reply
                  </span>
                  <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-sm text-text-muted">
                    $MINI is live — A token for the tokens.fun community.
                    <br />
                    <br />
                    $MINI — built by @yourhandle
                    <br />
                    <br />
                    <span className="underline">https://tokens.fun</span>
                  </div>
                </div>

                <p className="px-2 mt-4 text-xs text-text-subtle">
                  The link in the reply is the resolved URL of the app you
                  included in the tweet — not a minidev-hosted link.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --- Security & AI Insights --- */}
      <section className="py-20 md:py-32">
        <div className="max-w-5xl mx-auto px-4 grid grid-cols-1 gap-12">
          {/* Security Gates */}
          <div className="relative p-8 md:p-12 rounded-[2.5rem] border border-border bg-bg-secondary/30 overflow-hidden">
            {/* Subtle Background Decoration */}
            <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/2 w-64 h-64 bg-primary/5 blur-[80px] rounded-full" />

            <div className="relative">
              <div className="flex items-center gap-3 mb-6">
                <div>
                  <h2 className="font-instrument-serif text-3xl">
                    The Safety Check
                  </h2>
                  <p className="text-text-muted text-sm mt-1">
                    Ensuring quality launches through automated validation.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {gates.map((gate, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 p-4 rounded-2xl bg-bg border border-border/50 transition-colors hover:border-primary/30"
                  >
                    <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <Check size={14} className="text-primary" />
                    </div>
                    <span className="text-sm font-medium text-text-subtle">
                      {gate}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* AI Parsing */}
          {/* <div className="flex flex-col justify-center">
            <div className="flex items-center gap-3 mb-6">
              <Sparkles className="text-primary" />
              <span className="text-xs font-bold uppercase tracking-widest text-text-subtle">
                Powered by Claude
              </span>
            </div>
            <h2 className="font-instrument-serif text-4xl mb-6">
              Intent over Syntax.
            </h2>
            <div className="space-y-6 text-text-muted leading-relaxed">
              <p>
                You don't need a specific command. Claude parses every mention
                to extract
                <strong> Token Names</strong>, <strong>$TICKERS</strong>, and
                <strong> Descriptions</strong> from your context.
              </p>
              <p>
                It reads your tweet, any parent thread you're replying to, and
                even attached images to build the vision. If it's vague, Claude
                resolves it.
              </p>
              <div className="pt-4 flex gap-4">
                <div className="flex-1 p-4 rounded-2xl bg-bg-secondary border border-border">
                  <p className="text-xs font-bold uppercase mb-2">
                    Hard Validation
                  </p>
                  <ul className="text-[11px] space-y-1">
                    <li>• Symbol: Max 10 chars, Uppercase</li>
                    <li>• Name: Max 50 chars</li>
                  </ul>
                </div>
                <div className="flex-1 p-4 rounded-2xl bg-bg-secondary border border-border">
                  <p className="text-xs font-bold uppercase mb-2">Timing</p>
                  <ul className="text-[11px] space-y-1">
                    <li>• Flow A: ~3-5 mins (App Build)</li>
                    <li>• Flow B: ~10 seconds</li>
                  </ul>
                </div>
              </div>
            </div>
          </div> */}
        </div>
      </section>
    </div>
  );
}

function TimelineStep({
  num,
  title,
  body,
  active = false,
}: {
  num: string;
  title: string;
  body: string;
  active?: boolean;
}) {
  return (
    <div className="relative">
      <div
        className={`absolute -left-[41px] top-1 w-4 h-4 rounded-full border-2 bg-bg ${active ? "border-primary" : "border-border"}`}
      >
        {active && (
          <div className="absolute inset-1 rounded-full bg-primary animate-pulse" />
        )}
      </div>
      <div>
        <div className="flex items-center gap-3 mb-1">
          <span className="text-sm font-bold text-text-subtle font-mono">
            {num}
          </span>
          <h4 className="font-bold text-lg">{title}</h4>
        </div>
        <p className="text-sm text-text-muted leading-relaxed">{body}</p>
      </div>
    </div>
  );
}
