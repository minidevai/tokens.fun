import { IoPersonOutline } from "react-icons/io5";

export default function AboutSection() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-16 md:py-24 text-text">
      {/* 1. Title and Header Content */}
      <div className="mb-16">
        <div className="flex items-center gap-2 mb-8">
          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></div>
          <span className="text-xs font-semibold tracking-widest text-text-subtle uppercase">
            About Tokens
          </span>
        </div>

        <h1 className="text-5xl md:text-7xl font-light leading-[1.05] tracking-tight mb-12 font-instrument-serif">
          The home for onchain builders
        </h1>

        <div className="space-y-6 text-lg leading-relaxed text-text-muted max-w-2xl">
          <p>
            Tokens is a platform where anyone can launch an onchain startup. You
            bring an idea. We generate a working app for free — frontend,
            backend, and smart contracts — and create a token alongside it. From
            the moment you go live, your community can back you by buying your
            token, and your app starts generating revenue.
          </p>
          <p>
            That is the whole thing. An idea goes in. A live product with a
            token and built-in monetisation comes out.
          </p>
        </div>
      </div>

      <hr className="my-12 border-border" />

      {/* 2. Why We Exist Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          Why we exist
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-8">
          Tokens lack durability.
        </h2>
        <div className="space-y-6 text-text-muted leading-relaxed">
          <p>
            Crypto gave the world a remarkable tool for capital formation — the
            token. Anyone, anywhere, can launch a token and raise funding from a
            global market. But almost every token launched today has the same
            fatal flaw:{" "}
            <strong className="text-text font-semibold">
              there is nothing behind it after launch day.
            </strong>{" "}
            No product. No revenue. No reason to exist beyond speculation.
          </p>

          <div className="border-l-2 border-primary pl-6 py-4 my-8">
            <p className="text-xl font-title leading-relaxed text-text">
              "Tokens launch, trade, and die. Not because the ideas were bad.
              Because there was no mechanism to turn the idea into something
              real."
            </p>
          </div>

          <p>
            Launchpads made this worse, not better. Most launchpads profit from
            trading volume regardless of whether the tokens they launch succeed
            or fail. They need a constant supply of new tokens. When one dies,
            another launches. The launchpad wins either way. Builders don't.
          </p>
          <p>
            We believe this is fundamentally broken. And we believe the fix is
            architectural, not incremental.
          </p>
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 3. How It Works Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          How it works
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-8">
          From idea to an onchain startup
        </h2>
        <p className="text-text-muted mb-8">
          Every launch on Tokens follows the same sequence. You only need to
          show up with an idea — the platform handles everything else.
        </p>

        <div className="space-y-0">
          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border">
            <span className="text-xs font-bold text-text-subtle pt-1">01</span>
            <div>
              <h3 className="font-bold text-text mb-2 text-lg">
                Create your app
              </h3>
              <p className="text-text-muted text-sm leading-relaxed">
                Choose from pre-built templates — Launchpad, Prediction Market,
                and more — or apply to{" "}
                <a
                  href="/founders"
                  className="text-text font-semibold underline decoration-text-muted underline-offset-4 hover:decoration-text"
                >
                  Token Founders
                </a>{" "}
                to have a fully custom product built end-to-end for free. No
                code required.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border">
            <span className="text-xs font-bold text-text-subtle pt-1">02</span>
            <div>
              <h3 className="font-bold text-text mb-2 text-lg">
                Launch your token
              </h3>
              <p className="text-text-muted text-sm leading-relaxed">
                A token is created alongside your app. Your community can back
                you from the moment you go live — buying the token as a signal
                that they believe in the idea. This is how demand gets validated
                before you over-invest in building.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border">
            <span className="text-xs font-bold text-text-subtle pt-1">03</span>
            <div>
              <h3 className="font-bold text-text mb-2 text-lg">
                Earn from day one
              </h3>
              <p className="text-text-muted text-sm leading-relaxed">
                Two revenue streams are built into every launch: token trading
                fees every time your token changes hands, and app-level
                monetisation inside the product itself. Both start earning
                immediately.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[40px_1fr] gap-4 py-8 border-b border-border last:border-none">
            <span className="text-xs font-bold text-text-subtle pt-1">04</span>
            <div>
              <h3 className="font-bold text-text mb-2 text-lg">The buyback</h3>
              <p className="text-text-muted text-sm leading-relaxed">
                A percentage of every app's revenue is automatically used to buy
                back its token on the open market.
              </p>
              <p className="text-[13px] font-medium text-primary mt-3">
                This is what gives the token durability. Not hype — revenue.
              </p>
            </div>
          </div>
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 4. Fee Model Section */}
      {/* <section className="mb-24">
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          Fee model
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-6">
          How Tokens makes money
        </h2>
        <p className="text-text-muted mb-8">
          There are no listing fees, no upfront costs, and no charges for
          generating an app. Tokens earns a share of what it helps create — so
          our incentives are aligned with yours from day one.
        </p>

        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-bg-secondary border border-border rounded-2xl p-6">
            <span className="text-[10px] font-bold text-text-subtle uppercase mb-3 block">
              Fee stream 1
            </span>
            <h4 className="font-bold text-text mb-2">Token trading fees</h4>
            <p className="text-sm text-text-muted leading-relaxed">
              A percentage of every token trade on the platform flows to Tokens.
              As more apps launch and more tokens trade, this compounds.
            </p>
          </div>
          <div className="bg-bg-secondary border border-border rounded-2xl p-6">
            <span className="text-[10px] font-bold text-text-subtle uppercase mb-3 block">
              Fee stream 2
            </span>
            <h4 className="font-bold text-text mb-2">App revenue share</h4>
            <p className="text-sm text-text-muted leading-relaxed">
              A portion of each app's in-product revenue is shared with the
              platform. The better your app performs, the more Tokens earns
              alongside you.
            </p>
          </div>
        </div>
      </section> 

      <hr className="my-12 border-border" />*/}

      {/* 5. What Makes Us Different Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          What makes us different
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-8">
          Not a launchpad. A startup platform.
        </h2>
        <p className="text-text-muted mb-8">
          Most platforms in this space help you create a token, list it, and
          find buyers. What happens after is not their problem. Tokens is built
          around a different belief: that a token is only as valuable as the
          product behind it.
        </p>

        <div className="space-y-4">
          {[
            {
              title: "We build the app, not just the token",
              text: "Every launch on Tokens includes a working product. The token and the app are created together, not separately.",
            },
            {
              title: "Revenue is structural, not optional",
              text: "Monetisation is built into every app at the infrastructure level. You do not need to figure out how to make money — it is already there.",
            },
            {
              title: "The buyback connects product to token",
              text: "App revenue flows back into the token automatically. This creates a direct link between how well the product performs and what the token is worth.",
            },
            {
              title: "We validate before we build",
              text: "Launch the token first. If demand shows up, the full product gets built. If it does not, nothing gets wasted. The builder learns fast and moves on.",
            },
            {
              title: "The platform wins when you win",
              text: "Tokens earns from trading fees and app revenue — not listing fees. Our success is tied directly to the long-term success of every app launched here.",
            },
          ].map((item, i) => (
            <div
              key={i}
              className="flex gap-4 items-start py-4 border-b border-border last:border-none"
            >
              <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0"></div>
              <p className="text-text-muted text-sm leading-relaxed">
                <strong className="text-text font-semibold">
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
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          Vision
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-8">
          Building for the age of abundance
        </h2>
        <p className="text-text-muted mb-8">
          AI has collapsed the cost of building software to near zero. What once
          took a team of ten and months of work can now be done by one person in
          an afternoon. We believe the next decade will produce more software
          companies than the last fifty years combined. Here is what that future
          looks like:
        </p>

        <div className="space-y-6">
          <div className="flex gap-6 items-start">
            <span className="font-bold text-primary text-sm">1</span>
            <p className="text-text-muted text-sm leading-relaxed">
              <strong className="text-text">
                Most startups will be built by a small team with a big mission
              </strong>{" "}
              — not a hundred-person org with a war chest.
            </p>
          </div>
          <div className="flex gap-6 items-start">
            <span className="font-bold text-primary text-sm">2</span>
            <p className="text-text-muted text-sm leading-relaxed">
              <strong className="text-text">
                They will be global from day one
              </strong>{" "}
              — and a crypto-native payments stack will make that possible.
            </p>
          </div>
          <div className="flex gap-6 items-start">
            <span className="font-bold text-primary text-sm">3</span>
            <p className="text-text-muted text-sm leading-relaxed">
              <strong className="text-text">
                A growing number will be built by creators
              </strong>{" "}
              — founders who lead with ideas, taste, distribution, and speed,
              not engineering headcount.
            </p>
          </div>
        </div>

        <p className="text-text-muted text-sm leading-relaxed mt-12">
          We see a future where launching on Tokens is as meaningful as
          launching on Product Hunt was for a generation of web2 founders. Where
          builders from across the world can ship in minutes and have their idea
          validated, built, and earning revenue the same week. Where
          revenue-backed tokens become the standard, not the exception.
        </p>

        <p className="text-text-muted text-sm leading-relaxed mt-4">
          <strong className="text-text">
            We are building the infrastructure for that future. One template,
            one builder, one validated idea at a time.
          </strong>
        </p>
      </section>

      <hr className="my-12 border-border" />

      {/* 7. Team Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          Team
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-4">
          The people building it
        </h2>
        <p className="text-text-muted mb-10">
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
            {
              name: "Lamak",
              role: "Fullstack Engineer",
              image: "/images/Lamak.png",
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
              <p className="font-bold text-text text-base mb-1">
                {member.name}
              </p>
              <p className="text-sm text-text-subtle">{member.role}</p>
            </div>
          ))}

          {/* Dotted Card for Hiring */}
          <div className="border border-dashed border-[#34C759]/40 rounded-[2rem] p-6 flex flex-col items-start">
            <div className="w-12 h-12 border border-dashed border-[#34C759]/40 rounded-2xl mb-4 flex items-center justify-center text-primary font-bold">
              <IoPersonOutline />
            </div>
            <p className="font-bold text-primary text-sm mb-1">You?</p>
            <p className="text-xs text-text-subtle mb-3">Marketing and BD</p>
            <a
              href="https://jenil.com/hiring"
              target="_blank"
              className="text-[10px] font-bold bg-[#34C759]/10 text-primary -ml-1 px-3 py-1.5 rounded-full uppercase"
            >
              View opening
            </a>
          </div>
        </div>
      </section>

      <hr className="my-12 border-border" />

      {/* 8. Our Investors Section */}
      <section className="mb-24">
        <span className="text-xs font-bold text-text-subtle uppercase tracking-widest block mb-4">
          Our investors
        </span>
        <h2 className="text-3xl font-instrument-serif text-text mb-8">
          The people who believed first
        </h2>
        <p className="text-text-muted mb-8 text-sm leading-relaxed">
          Tokens is backed by investors who believed in this vision from its
          earliest days — many of whom have been on this journey since{" "}
          <a
            href="https://coinvise.co/growth"
            target="_blank"
            className="text-text font-semibold underline decoration-text-muted hover:decoration-text"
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
              <span className="text-xs font-bold text-text-muted">{inv}</span>
            </div>
          ))}
          <div className="border border-border rounded-xl p-4 flex flex-col items-center justify-center bg-[#f7f7f7]/20 text-center">
            <span className="text-xs font-bold text-text-muted leading-none">
              Pioneer
            </span>
            <span className="text-[9px] text-text-subtle mt-1 uppercase tracking-tighter">
              by Daniel Gross
            </span>
          </div>
        </div>

        <div className="mt-8 bg-bg-secondary p-6 rounded-2xl border border-border/50">
          <p className="text-sm text-text-muted leading-relaxed">
            And to the angels and supporters who backed us along the way.
            Building in public means building in front of the people who took a
            chance on you. Everything we do at Tokens is a culmination of our
            work on{" "}
            <a
              href="https://coinvise.co/growth"
              target="_blank"
              className="text-text font-semibold underline decoration-text-muted hover:decoration-text"
            >
              Coinvise
            </a>
            ,{" "}
            <a
              href="https://earnkit.com"
              target="_blank"
              className="text-text font-semibold underline decoration-text-muted hover:decoration-text"
            >
              EarnKit
            </a>
            , and{" "}
            <a
              href="https://minidev.fun"
              target="_blank"
              className="text-text font-semibold underline decoration-text-muted hover:decoration-text"
            >
              Minidev
            </a>
            .
          </p>
        </div>
      </section>

      {/* 9. Exit Title */}
      <div className="text-center">
        <h3 className="text-3xl md:text-5xl font-instrument-serif leading-tight text-text">
          Today we are tokenizing startups. <br />
          <span className="text-text-muted italic">
            Eventually, we will tokenize everything.
          </span>
        </h3>
      </div>
    </div>
  );
}
