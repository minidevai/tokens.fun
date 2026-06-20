"use client";

import { Check } from "lucide-react";

export default function BotSection() {
  const gates = [
    "Account age ≥ 30 days",
    "Followers ≥ 100",
    "Wallet linked on tokens.fun",
    "≥ 3 transactions on Base",
    "Limit: 2 agents/day",
    "No reserved or trademark tickers",
    "No trademarked names or impersonation",
    "No financial return language in description",
  ];

  return (
    <div className="text-foreground font-title">
      {/* --- Hero Section --- */}
      <section className="py-16 md:py-24 border-b border-border">
        <div className="max-w-5xl mx-auto px-4">
          <div className="flex items-center gap-2 mb-8">
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-widest text-subtle-foreground">
              The X Bot
            </span>
          </div>
          <h1 className="text-5xl md:text-7xl leading-[1.05] tracking-tight mb-12 font-instrument-serif">
            Launch an agent <br />
            <span className="text-subtle-foreground">straight from a tweet.</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl leading-relaxed">
            Mention the tokens.fun X bot and describe what your autonomous agent
            does. It launches as a coin on Base in minutes and the bot replies
            with the link. Two paths: describe a new agent, or bring an agent you
            already run. We launch agents only — standalone tokens, apps,
            startups, and memes are not supported.
          </p>
        </div>
      </section>

      {/* --- Dual Flow Timeline --- */}
      <section className="py-20 md:py-32 border-b border-border bg-background">
        <div className="max-w-6xl mx-auto px-4">
          <div className="mb-16 text-center">
            <h2 className="font-instrument-serif text-4xl md:text-5xl mb-4">
              Choose Your Flow
            </h2>
            <p className="text-muted-foreground">
              The bot adapts based on whether you include a URL or just describe
              your agent.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 relative">
            {/* Vertical Divider (Desktop Only) */}
            <div className="hidden lg:block absolute left-1/2 top-0 bottom-0 w-px bg-background -translate-x-1/2" />

            {/* FLOW A: BUILD NEW */}
            <div className="space-y-12">
              <div className="flex items-center gap-4 mb-2">
                <span className="text-xs font-black uppercase tracking-widest text-subtle-foreground px-2 py-0.5 rounded bg-secondary border border-border">
                  Flow A
                </span>
                <h3 className="text-2xl font-bold">Describe a new agent</h3>
              </div>

              <div className="relative pl-8 space-y-10 border-l-2 border-primary/20 ml-6">
                <TimelineStep
                  num="01"
                  title="Mention @tokensdotfun"
                  body="Describe an autonomous agent with a clear job — e.g. 'an agent that trades memecoins on Base' or 'an agent that ships AI side projects'. Plain token requests with no agent behind them are ignored."
                />
                <TimelineStep
                  num="02"
                  title="Claude AI Parsing"
                  body="Claude extracts the agent name, symbol ($TICKER), and description from your text/images."
                />
                <TimelineStep
                  num="03"
                  title="Coin Deployment"
                  body="A coin for your agent is deployed on Base. No app is built — the coin's page shows the live chart and the fees it accrues."
                  //   active
                />
                <TimelineStep
                  num="04"
                  title="Live in Minutes"
                  body="The bot replies with a link to your agent's coin page on tokens.fun."
                />
              </div>

              <div>
                <div className="bg-background border border-border p-6 rounded-[2rem] mt-8">
                  <span className="text-xs font-bold text-subtle-foreground uppercase block mb-4">
                    Ideal Mention
                  </span>
                  <div className="p-4 rounded-xl bg-secondary border border-border italic text-sm text-muted-foreground mb-4">
                    "@tokensdotfun $GAMES — an agent that builds indie games and
                    earns onchain"
                  </div>

                  <span className="text-xs font-bold text-subtle-foreground uppercase block mb-4">
                    Bot Reply
                  </span>
                  <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-sm text-muted-foreground">
                    Your indie-games agent is live @yourhandle, have a look.
                    <br />
                    <br />
                    <span className="underline">
                      https://tokens.fun/coin/0x...
                    </span>
                  </div>
                </div>

                <p className="px-2 mt-4 text-xs text-subtle-foreground">
                  Must describe an agent with a real job. These work: <br />•{" "}
                  <span className="italic">
                    "@tokensdotfun $MUSIC — an agent that builds tools for
                    independent musicians and earns onchain"
                  </span>{" "}
                  <br />•{" "}
                  <span className="italic">
                    "@tokensdotfun $AILAB — an agent that ships AI side projects
                    and earns from usage"
                  </span>{" "}
                  <br />•{" "}
                  <span className="italic">
                    "@tokensdotfun $DEFI — an agent that builds DeFi tools on
                    Base and earns onchain"
                  </span>
                  <br />
                  These don&apos;t: &quot;make me a token&quot;, &quot;launch
                  $XYZ&quot; with no agent, memes, personal shoutouts.
                </p>
              </div>
            </div>

            {/* FLOW B: BRING AN AGENT YOU RUN */}
            <div className="space-y-12">
              <div className="flex items-center gap-4 mb-2">
                <span className="text-xs font-black uppercase tracking-widest text-subtle-foreground px-2 py-0.5 rounded bg-secondary border border-border">
                  Flow B
                </span>
                <h3 className="text-2xl font-bold">Bring an agent you run</h3>
              </div>

              <div className="relative pl-8 space-y-10 border-l-2 border-border ml-6">
                <TimelineStep
                  num="01"
                  title="Include a link"
                  body="Link to an agent you already run. The link is saved to your coin's page as a social link — it is never embedded, previewed, or rebuilt."
                />
                <TimelineStep
                  num="02"
                  title="Agent Extraction"
                  body="Claude reads the link and your text to name the agent, derive its $TICKER, and describe what it does."
                />
                <TimelineStep
                  num="03"
                  title="Direct Deployment"
                  body="A coin is deployed immediately on Base with your agent's link saved to its page."
                  //   active
                />
                <TimelineStep
                  num="04"
                  title="Instant Reply"
                  body="The bot replies within seconds with a link to your agent's coin page."
                />
              </div>

              <div>
                <div className="bg-background border border-border p-6 rounded-[2rem] mt-8">
                  <span className="text-xs font-bold text-subtle-foreground uppercase block mb-4">
                    Ideal Mention
                  </span>
                  <div className="p-4 rounded-xl bg-secondary border border-border italic text-sm text-muted-foreground mb-4">
                    "@tokensdotfun $TKN — launch my agent, it's live at
                    https://example-agent.demo"
                  </div>

                  <span className="text-xs font-bold text-subtle-foreground uppercase block mb-4">
                    Bot Reply
                  </span>
                  <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-sm text-muted-foreground">
                    Your agent is live @yourhandle, have a look.
                    <br />
                    <br />
                    <span className="underline">https://tokens.fun/coin/0x...</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --- Security & AI Insights --- */}
      <section className="py-20 md:py-32">
        <div className="max-w-5xl mx-auto px-4 grid grid-cols-1 gap-12">
          {/* Security Gates */}
          <div className="relative p-8 md:p-12 rounded-[2.5rem] border border-border bg-background overflow-hidden">
            <div className="relative">
              <div className="flex items-center gap-3 mb-6">
                <div>
                  <h2 className="font-instrument-serif text-3xl">
                    The Safety Check
                  </h2>
                  <p className="text-muted-foreground text-sm mt-1">
                    Every launch passes these checks before deployment. All
                    thresholds are configurable.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {gates.map((gate, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 p-4 rounded-2xl bg-background border border-border/50 transition-colors hover:border-primary/30"
                  >
                    <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <Check size={14} className="text-primary" />
                    </div>
                    <span className="text-sm font-medium text-subtle-foreground">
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
              <span className="text-xs font-bold uppercase tracking-widest text-subtle-foreground">
                Powered by Claude
              </span>
            </div>
            <h2 className="font-instrument-serif text-4xl mb-6">
              Intent over Syntax.
            </h2>
            <div className="space-y-6 text-muted-foreground leading-relaxed">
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
                <div className="flex-1 p-4 rounded-2xl bg-secondary border border-border">
                  <p className="text-xs font-bold uppercase mb-2">
                    Hard Validation
                  </p>
                  <ul className="text-[11px] space-y-1">
                    <li>• Symbol: Max 10 chars, Uppercase</li>
                    <li>• Name: Max 50 chars</li>
                  </ul>
                </div>
                <div className="flex-1 p-4 rounded-2xl bg-secondary border border-border">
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
        className={`absolute -left-[41px] top-1 w-4 h-4 rounded-full border-2 bg-background ${active ? "border-primary" : "border-border"}`}
      >
        {active && (
          <div className="absolute inset-1 rounded-full bg-primary animate-pulse" />
        )}
      </div>
      <div>
        <div className="flex items-center gap-3 mb-1">
          <span className="text-sm font-bold text-subtle-foreground font-mono">
            {num}
          </span>
          <h4 className="font-bold text-lg">{title}</h4>
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">{body}</p>
      </div>
    </div>
  );
}
