import { IoPersonOutline } from "react-icons/io5";

export default function AboutSection() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-16 md:py-24 text-foreground">
      {/* 1. Title and Header Content */}
      <div className="mb-16">
        <div className="flex items-center gap-2 mb-8">
          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></div>
          <span className="text-xs font-semibold tracking-widest text-subtle-foreground uppercase">
            About Tokens
          </span>
        </div>

        <h1 className="text-5xl md:text-7xl leading-[1.05] tracking-tight mb-12 font-instrument-serif">
          The home for agents that earn
        </h1>

        <div className="space-y-6 text-lg leading-relaxed text-muted-foreground max-w-2xl">
          <p>
            Tokens is a platform for launching AI agents that earn onchain. You
            bring an agent, or bring an idea and we build one for free, and it
            goes live with a token. The agent runs a real service, earns real
            revenue, and that revenue automatically buys back its token. The
            better the agent performs, the stronger the token gets.
          </p>
          <p>
            That is the whole thing. An agent goes in. A live, earning onchain
            business, with a token and a built-in buyback, comes out.
          </p>
        </div>
      </div>

      <hr className="my-12 border-border" />

      {/* 2. Why We Exist Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block mb-4">
          Why we exist
        </span>
        <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] mb-5">
          Tokens lack durability.
        </h2>
        <div className="space-y-6 text-muted-foreground">
          <p>
            Crypto gave the world a remarkable tool for capital formation: the
            token. Anyone, anywhere, can launch one and raise from a global
            market. But almost every token launched today has the same fatal
            flaw:{" "}
            <strong className="text-foreground font-semibold">
              there is nothing behind it after launch day.
            </strong>{" "}
            No product. No revenue. No reason to exist beyond speculation.
          </p>

          <div className="border-l-2 border-primary pl-6 py-4 my-8">
            <p className="text-xl font-title text-foreground ">
              Tokens launch, trade, and die. Not because the ideas were bad, but
              because there was no mechanism to turn the idea into something
              real.
            </p>
          </div>

          <p>
            Launchpads made this worse, not better. Most profit from trading
            volume whether the tokens they launch live or die. They need a
            constant supply of new ones, so when one dies, another launches, and
            the launchpad wins either way. Builders don&apos;t.
          </p>
          <p>
            We think that is fundamentally broken, and that the fix is
            architectural, not incremental.
          </p>
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 3. How It Works Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block mb-4">
          How it works
        </span>
        <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] mb-5">
          From agent to onchain business
        </h2>
        <p className="text-muted-foreground mb-8">
          Every launch on Tokens follows the same sequence. You show up with an
          agent, or an idea for one, and the platform handles the rest.
        </p>

        <div className="space-y-0">
          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border">
            <span className="font-bold text-subtle-foreground pt-1">01</span>
            <div>
              <h3 className="font-bold text-foreground mb-2 text-lg">
                Build your agent
              </h3>
              <p className="text-muted-foreground ">
                Pick a template or bring your own. We build it and wire it for
                free, with onchain payments built in so it can charge for what
                it does. No code required.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border">
            <span className="font-bold text-subtle-foreground pt-1">02</span>
            <div>
              <h3 className="font-bold text-foreground mb-2 text-lg">
                Launch your token
              </h3>
              <p className="text-muted-foreground ">
                A token is created alongside the agent. Your community can back
                you from the moment you go live, buying the token as a signal
                that they believe in it. Demand gets validated before you
                over-invest in building.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border">
            <span className="font-bold text-subtle-foreground pt-1">03</span>
            <div>
              <h3 className="font-bold text-foreground mb-2 text-lg">
                Earn from day one
              </h3>
              <p className="text-muted-foreground ">
                Two revenue streams are built into every launch: trading fees
                each time the token changes hands, and the agent&apos;s own
                onchain earnings from the service it runs. Both start
                immediately.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border last:border-none">
            <span className="font-bold text-subtle-foreground pt-1">04</span>
            <div>
              <h3 className="font-bold text-foreground mb-2 text-lg">
                The buyback
              </h3>
              <p className="text-muted-foreground ">
                A share of the agent&apos;s revenue is automatically used to buy
                back its token on the open market.
              </p>
              <p className=" font-medium text-primary mt-3">
                This is what gives the token durability. Not hype. Revenue.
              </p>
            </div>
          </div>
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 5. What Makes Us Different Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block mb-4">
          What makes us different
        </span>
        <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] mb-5">
          Not a launchpad. A startup platform.
        </h2>
        <p className="text-muted-foreground mb-8">
          Most platforms here help you mint a token, list it, and find buyers.
          What happens next is not their problem. Tokens is built on a different
          belief: a token is only as valuable as the thing earning behind it.
        </p>

        <div className="space-y-4">
          {[
            {
              title: "We build the agent, not just the token",
              text: "Every launch includes a working agent that does real work. The agent and the token are created together, not separately.",
            },
            {
              title: "Revenue is structural, not optional",
              text: "Monetisation is wired into every agent at the infrastructure level. You do not have to figure out how to make money — it is already there.",
            },
            {
              title: "The buyback connects revenue to the token",
              text: "Earnings flow back into the token automatically, tying what the token is worth to how well the agent actually performs.",
            },
            {
              title: "We validate before we over-build",
              text: "A working version goes live and starts earning from day one. If demand and revenue show up, it gets built out further. If they don't, nothing is wasted and you move on fast.",
            },
            {
              title: "The platform wins only when you win",
              text: "Tokens earns from trading fees and a share of agent revenue, never listing fees. Our success is tied to the long-term success of everything launched here.",
            },
          ].map((item, i) => (
            <div
              key={i}
              className="flex gap-4 items-start py-4 border-b border-border last:border-none"
            >
              <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0"></div>
              <p className="text-muted-foreground ">
                <strong className="text-foreground font-semibold">
                  {item.title}.
                </strong>{" "}
                {item.text}
              </p>
            </div>
          ))}
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 6. Vision Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block mb-4">
          Vision
        </span>
        <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] mb-5">
          Building for the age of abundance
        </h2>
        <p className="text-muted-foreground mb-8">
          AI has collapsed the cost of building software to near zero. What once
          took a team of ten and months of work can now be done by one person in
          an afternoon. We think the next decade will produce more software
          companies than the last fifty years combined. That future looks like
          this:
        </p>

        <div className="space-y-6">
          <div className="flex gap-6 items-start">
            <span className="font-bold text-foreground ">1</span>
            <p className="text-muted-foreground ">
              <strong className="text-foreground ">
                Most will be built by a small team with a big mission
              </strong>
              , not a hundred-person org with a war chest.
            </p>
          </div>
          <div className="flex gap-6 items-start">
            <span className="font-bold text-foreground ">2</span>
            <p className="text-muted-foreground ">
              <strong className="text-foreground ">
                They will be global from day one
              </strong>
              , and a crypto-native payments stack makes that possible.
            </p>
          </div>
          <div className="flex gap-6 items-start">
            <span className="font-bold text-foreground ">3</span>
            <p className="text-muted-foreground ">
              <strong className="text-foreground ">
                A growing number will be agents
              </strong>
              , run by founders who lead with ideas, taste, distribution, and
              speed, not engineering headcount.
            </p>
          </div>
        </div>

        <p className="text-muted-foreground  mt-12">
          We see a future where launching on Tokens means what launching on
          Product Hunt meant for a generation of web2 founders. Where anyone,
          anywhere, can ship in minutes and have an idea validated, built, and
          earning in the same week. Where revenue-backed tokens are the
          standard, not the exception.
        </p>

        <p className="text-muted-foreground  mt-4">
          <strong className="text-foreground ">
            We are building the infrastructure for that future. One agent, one
            token, one real business at a time.
          </strong>
        </p>
      </section>

      <hr className="my-12 border-border" />

      {/* 7. Team Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block mb-4">
          Team
        </span>
        <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] mb-5">
          The people building it
        </h2>
        <p className="text-muted-foreground mb-10">
          A small team, a focused mission.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {[
            {
              name: "Jenil",
              role: "CEO",
              image: "/images/Jenil.png",
            },
            {
              name: "Nemil",
              role: "Founding Engineer",
              image: "/images/Nemil.png",
            },
            {
              name: "Ayush",
              role: "Backend Engineer",
              image: "/images/Ayush.png",
            },
          ].map((member, i) => (
            <div
              key={i}
              className="bg-[#f7f7f7]/20 border border-border rounded-[2rem] p-6 flex flex-col items-start"
            >
              <div className="w-12 h-12 overflow-hidden bg-[#12321C] rounded-2xl mb-4 border border-border">
                <img
                  src={member.image}
                  alt={member.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <p className="font-bold text-foreground text-base mb-1">
                {member.name}
              </p>
              <p className="text-sm text-subtle-foreground">{member.role}</p>
            </div>
          ))}

          {/* Dotted Card for Hiring — temporarily hidden */}
          {/* <div className="border border-dashed border-[#34C759]/40 rounded-[2rem] p-6 flex flex-col items-start">
            <div className="w-12 h-12 border border-dashed border-[#34C759]/40 rounded-2xl mb-4 flex items-center justify-center text-primary font-bold">
              <IoPersonOutline />
            </div>
            <p className="font-bold text-primary text-sm mb-1">You?</p>
            <p className="text-xs text-subtle-foreground mb-3">
              Marketing and BD
            </p>
            <a
              href="https://jenil.com/hiring"
              target="_blank"
              className="text-[10px] font-bold bg-[#34C759]/10 text-primary -ml-1 px-3 py-1.5 rounded-full uppercase"
            >
              View opening
            </a>
          </div> */}
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 8. Our Investors Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block mb-4">
          Our investors
        </span>
        <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] mb-5">
          The people who believed first
        </h2>
        <p className="text-muted-foreground mb-8 ">
          Tokens is backed by investors who believed in this vision from its
          earliest days — many of whom have been on this journey since{" "}
          <a
            href="https://coinvise.co/growth"
            target="_blank"
            className="text-foreground font-semibold underline decoration-text-muted hover:decoration-text"
          >
            Coinvise
          </a>{" "}
          and have continued to support the mission through every pivot,
          rebuild, and evolution.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {[
            "Galaxy Digital",
            "IDEO CoLab Ventures",
            "DeFi Alliance",
            "Volt Capital",
            "The LAO",
            "Acapital",
            "Scalar Capital",
            "Global Coin Research",
          ].map((inv) => (
            <div
              key={inv}
              className="border border-border rounded-xl p-4 flex items-center justify-center bg-[#f7f7f7]/20"
            >
              <span className="text-xs font-bold text-muted-foreground">
                {inv}
              </span>
            </div>
          ))}
          <div className="border border-border rounded-xl p-4 flex flex-col items-center justify-center bg-[#f7f7f7]/20 text-center">
            <span className="text-xs font-bold text-muted-foreground leading-none">
              Pioneer
            </span>
            <span className="text-[9px] text-subtle-foreground mt-1 uppercase tracking-tighter">
              by Daniel Gross
            </span>
          </div>
        </div>

        <div className="mt-8 bg-secondary p-6 rounded-2xl border border-border/50">
          <p className="text-muted-foreground ">
            And to the angels and supporters who backed us along the way.
            Building in public means building in front of the people who took a
            chance on you. Everything we do at Tokens is a culmination of our
            work on{" "}
            <a
              href="https://coinvise.co/growth"
              target="_blank"
              className="text-foreground font-semibold underline decoration-text-muted hover:decoration-text"
            >
              Coinvise
            </a>
            ,{" "}
            <a
              href="https://earnkit.com"
              target="_blank"
              className="text-foreground font-semibold underline decoration-text-muted hover:decoration-text"
            >
              EarnKit
            </a>
            , and{" "}
            <a
              href="https://minidev.fun"
              target="_blank"
              className="text-foreground font-semibold underline decoration-text-muted hover:decoration-text"
            >
              Minidev
            </a>
            .
          </p>
        </div>
      </section>

      {/* 9. Exit Title */}
      <div className="text-center">
        <h3 className="text-3xl md:text-5xl font-instrument-serif leading-tight text-foreground">
          Today we are tokenizing agents. <br />
          <span className="text-muted-foreground italic">
            Eventually, we will tokenize everything.
          </span>
        </h3>
      </div>
    </div>
  );
}
