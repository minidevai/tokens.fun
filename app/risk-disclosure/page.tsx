"use client";

import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";

export default function RiskDisclosurePage() {
  return (
    <div className="min-h-screen bg-bg text-text">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 py-16 md:py-24">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-4xl md:text-5xl font-bold mb-3 font-title whitespace-nowrap">
            RISK DISCLOSURE
          </h1>
          <p className="text-text-subtle text-md">
            Last updated: 26th December, 2025
          </p>
        </div>

        {/* Intro */}
        <div className="mb-12 pb-8 border-b border-border">
          <p className="text-text-muted leading-relaxed mb-4">
            This Risk Disclosure is provided by{" "}
            <span className="font-semibold text-text">tokens.fun</span> ("we,"
            "our," or "us") to inform users of the material risks associated
            with using our Services. By accessing or using tokens.fun, you
            acknowledge that you have read, understood, and accepted the risks
            described below.
          </p>
          <p className="text-text-muted leading-relaxed mb-4">
            This disclosure does{" "}
            <span className="font-semibold text-text">not</span> describe all
            possible risks. You should not use tokens.fun unless you fully
            understand and are willing to accept the possibility of{" "}
            <span className="font-semibold text-text">total loss</span>.
          </p>
        </div>

        {/* Section 1 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            1. GENERAL NATURE OF TOKENS.FUN
          </h2>
          <p className="text-text-muted leading-relaxed mb-6">
            tokens.fun is a{" "}
            <span className="font-semibold text-text">
              non-custodial software interface
            </span>{" "}
            that enables users to interact with third-party smart contracts and
            decentralized protocols to create and trade ERC-20 tokens
            ("Appcoins").
          </p>

          <p className="text-text-muted mb-4 font-medium">tokens.fun:</p>
          <ul className="space-y-3 mb-6">
            {[
              "does not custody assets",
              "does not control tokens after creation",
              "does not operate an exchange",
              "does not guarantee liquidity, value, or outcomes",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="text-text-muted">
            All actions occur{" "}
            <span className="font-semibold text-text">at your own risk</span>.
          </p>
        </section>

        {/* Section 2 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            2. RISK OF TOTAL LOSS
          </h2>
          <p className="text-text-muted leading-relaxed mb-6">
            Digital assets are highly speculative. You may lose{" "}
            <span className="font-semibold text-text">some or all</span> of the
            value of tokens you create, acquire, or trade.
          </p>

          <p className="text-text-muted mb-4 font-medium">
            Losses may occur due to:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "price volatility",
              "lack of liquidity",
              "abandonment of a token or project",
              "market manipulation",
              "regulatory action",
              "technical failure",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="text-text-muted">
            You should never use funds you cannot afford to lose.
          </p>
        </section>

        {/* Section 3 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            3. SMART CONTRACT RISK
          </h2>
          <p className="text-text-muted mb-4 font-medium">
            Smart contracts are experimental technology and may contain:
          </p>
          <ul className="space-y-3 mb-4">
            {[
              "bugs",
              "vulnerabilities",
              "logic errors",
              "undiscovered exploits",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="text-text-muted mb-4 font-medium">
            These issues may result in:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "permanent loss of funds",
              "inability to trade or transfer tokens",
              "unexpected token behavior",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="text-text-subtle">
            tokens.fun does <span className="font-semibold text-text">not</span>{" "}
            audit or guarantee the security of smart contracts you interact
            with.
          </p>
        </section>

        {/* Section 4 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            4. THIRD-PARTY PROTOCOL RISK
          </h2>
          <p className="text-text-muted leading-relaxed mb-6">
            Trading and liquidity for Appcoins occurs through{" "}
            <span className="font-semibold text-text">
              third-party decentralized protocols
            </span>
            , including but not limited to Uniswap and Clanker v4.
          </p>

          <p className="text-text-muted mb-4 font-medium">
            tokens.fun does <span className="font-semibold text-text">not</span>
            :
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "control these protocols",
              "control liquidity pools",
              "set prices or fees",
              "guarantee execution or uptime",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-subtle">
            Failures, exploits, upgrades, forks, or shutdowns of these protocols
            may result in loss.
          </p>
        </section>

        {/* Section 5 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            5. IRREVERSIBLE TRANSACTIONS
          </h2>
          <p className="text-text-muted leading-relaxed mb-6">
            Blockchain transactions are{" "}
            <span className="font-semibold text-text">irreversible</span> once
            confirmed.
          </p>

          <p className="text-text-muted mb-4 font-medium">tokens.fun cannot:</p>
          <ul className="space-y-3 mb-6">
            {[
              "reverse transactions",
              "recover lost funds",
              "correct user errors",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            Sending assets to the wrong address or interacting with the wrong
            contract may result in permanent loss.
          </p>
        </section>

        {/* Section 6 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            6. MARKET MANIPULATION & MEV
          </h2>
          <p className="text-text-muted mb-4 font-medium">
            Token markets may be subject to:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "front-running",
              "sandwich attacks",
              "MEV extraction",
              "wash trading",
              "price manipulation",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-subtle">
            These activities may cause significant losses and unfavorable
            execution prices.
          </p>
        </section>

        {/* Section 7 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            7. LIQUIDITY & PRICING RISK
          </h2>
          <p className="text-text-muted mb-4 font-medium">Appcoins may:</p>
          <ul className="space-y-3 mb-6">
            {[
              "have little or no liquidity",
              "experience extreme price swings",
              "be impossible to sell at desired prices",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            Liquidity may be removed or never added. tokens.fun does not
            guarantee liquidity.
          </p>
        </section>

        {/* Section 8 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            8. TOKEN CREATOR RISK
          </h2>
          <p className="text-text-muted leading-relaxed mb-4">
            Tokens created on tokens.fun are{" "}
            <span className="font-semibold text-text">user-generated</span>.
          </p>
          <p className="text-text-muted mb-4 font-medium">
            tokens.fun does <span className="font-semibold text-text">not</span>
            :
          </p>
          <ul className="space-y-3 mb-4">
            {[
              "vet creators",
              "verify claims",
              "guarantee legitimacy",
              "ensure ongoing development",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted mb-4 font-medium">Creators may:</p>
          <ul className="space-y-3 mb-6">
            {[
              "abandon projects",
              "change token economics",
              "make misleading statements",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            You are responsible for your own evaluation.
          </p>
        </section>

        {/* Section 9 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            9. REGULATORY & LEGAL RISK
          </h2>
          <p className="text-text-muted leading-relaxed mb-4">
            Digital asset laws are uncertain and evolving.
          </p>
          <p className="text-text-muted mb-4 font-medium">Risks include:</p>
          <ul className="space-y-3 mb-6">
            {[
              "new regulations or bans",
              "reclassification of tokens as securities or financial instruments",
              "restrictions on usage, trading, or access",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            tokens.fun does not guarantee compliance with any jurisdiction's
            laws. You are solely responsible for determining whether your use of
            the Services is lawful.
          </p>
        </section>

        {/* Section 10 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            10. NO INVESTMENT ADVICE
          </h2>
          <p className="text-text-muted mb-4 font-medium">
            tokens.fun does <span className="font-semibold text-text">not</span>{" "}
            provide:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "investment advice",
              "financial advice",
              "legal or tax advice",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            Any information displayed is for{" "}
            <span className="font-semibold text-text">
              informational purposes only
            </span>{" "}
            and should not be relied upon.
          </p>
        </section>

        {/* Section 11 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            11. TECHNOLOGY & NETWORK RISK
          </h2>
          <p className="text-text-muted mb-4 font-medium">Risks include:</p>
          <ul className="space-y-3 mb-6">
            {[
              "blockchain congestion",
              "network outages",
              "software bugs",
              "wallet incompatibility",
              "chain re-organizations",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            These issues may delay or prevent transactions.
          </p>
        </section>

        {/* Section 12 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            12. NO GUARANTEES
          </h2>
          <p className="text-text-muted mb-4 font-medium">
            tokens.fun makes{" "}
            <span className="font-semibold text-text">no guarantees</span>{" "}
            regarding:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "token value",
              "future utility",
              "liquidity",
              "performance",
              "success of any project",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            Past performance is not indicative of future results.
          </p>
        </section>

        {/* Section 13 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            13. ASSUMPTION OF RISK
          </h2>
          <p className="text-text-muted leading-relaxed mb-4">
            By using tokens.fun, you expressly acknowledge and agree that:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "you understand the risks described above",
              "you accept full responsibility for your actions",
              "tokens.fun is not liable for losses you incur",
            ].map((item, index) => (
              <li key={index} className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-text-muted">
            If you do not understand or accept these risks,{" "}
            <span className="font-semibold text-text">
              do not use tokens.fun
            </span>
            .
          </p>
        </section>

        {/* Final Notice */}
        <section className="mt-10 mb-20">
          <h2 className="text-2xl md:text-3xl font-bold mb-6 text-text font-title">
            FINAL NOTICE
          </h2>
          <p className="text-text-muted leading-relaxed mb-4">
            Digital assets are{" "}
            <span className="font-semibold text-text">high-risk</span> and{" "}
            <span className="font-semibold text-text">experimental</span>.
          </p>
          <p className="text-text-muted">
            Only experienced users who understand decentralized systems should
            use tokens.fun.
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
