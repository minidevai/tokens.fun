"use client";

import Navbar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";

export default function AIAgentTermsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 py-16 md:py-24">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-4xl md:text-5xl font-bold mb-3 font-funnel-display">
            AI AGENT DEPLOYMENT AGREEMENT
          </h1>
          <p className="text-subtle-foreground text-md">
            Last updated: January 29, 2026
          </p>
        </div>

        {/* Intro */}
        <div className="mb-12 pb-8 border-b border-border">
          <p className="text-muted-foreground leading-relaxed mb-4">
            This AI Agent Deployment Agreement ("Addendum") is entered into by
            and between:
          </p>
          <p className="text-muted-foreground leading-relaxed mb-4">
            <span className="font-semibold text-foreground">Tokenfi Limited</span>,
            a British Virgin Islands company, operating Minidev (collectively, "TokenFi,"
            "we," "us"), and
          </p>
          <p className="text-muted-foreground leading-relaxed mb-4">
            <span className="font-semibold text-foreground">You</span>, the
            individual or entity deploying an AI agent using Minidev ("User,"
            "you").
          </p>
          <p className="text-muted-foreground leading-relaxed mb-6">
            This Addendum supplements and forms part of the Tokenfi Limited Terms &
            Conditions ("Master Terms"). In the event of any conflict, this
            Addendum shall prevail with respect to AI agent deployment.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            <span className="font-semibold text-foreground">
              By deploying an AI agent using Minidev, you agree to be bound by
              this Addendum.
            </span>
          </p>
        </div>

        {/* Section 1 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">1. SCOPE</h2>
          <p className="text-muted-foreground leading-relaxed mb-4">
            This Addendum applies to any AI agent deployed through Minidev that:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "uses the Agent Template",
              "operates autonomously or semi-autonomously",
              "interacts with third-party services via API keys you provide",
              "executes blockchain transactions",
              "generates content or communications",
              "creates or manages tokens",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 2 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            2. AGENT DEPLOYMENT
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            2.1 Your Responsibilities
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            When deploying an AI agent, you are responsible for:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "providing valid API keys for required services",
              "configuring agent parameters and limits",
              "setting appropriate safeguards",
              "monitoring agent activity",
              "compliance with all applicable laws",
              "consequences of all agent actions",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            2.2 API Keys
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            You provide your own third-party API keys (e.g., Anthropic,
            X/Twitter, trading APIs).
          </p>
          <p className="text-muted-foreground mb-4 font-medium">
            You acknowledge that:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "keys are stored encrypted but you bear risk of compromise",
              "you are responsible for API costs incurred by your agent",
              "you must comply with API provider terms of service",
              "API providers may suspend your accounts for policy violations",
              "TokenFi is not responsible for API provider actions",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            2.3 TokenFi's Role
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">TokenFi:</p>
          <ul className="space-y-3 mb-6">
            {[
              "provides hosting infrastructure for your agent",
              "does not control agent decisions or outputs",
              "does not review agent-generated content",
              "does not endorse or validate agent behavior",
              "may suspend agents that violate Terms",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 3 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            3. AGENT CAPABILITIES & LIMITS
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            3.1 Permitted Capabilities
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            Agents may be configured to:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "interact with AI services (chat, completion)",
              "post to social media platforms",
              "execute blockchain transactions",
              "monitor wallets and markets",
              "generate and deploy applications",
              "create and manage tokens",
              "burn tokens based on configured logic",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            3.2 You Must Configure Limits
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            You are responsible for configuring appropriate limits, including:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "transaction amount limits",
              "posting frequency limits",
              "API usage limits",
              "spending limits",
              "action authorization requirements",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            <span className="font-semibold text-foreground">
              Failure to configure appropriate limits may result in unintended
              agent actions, including financial loss.
            </span>
          </p>

          <h3 className="text-xl font-semibold mb-4 text-foreground mt-6">
            3.3 Prohibited Agent Activities
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            Your agent may not:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "engage in fraud or deception",
              "harass or abuse others",
              "generate illegal content",
              "violate third-party terms of service",
              "manipulate markets",
              "evade sanctions or regulations",
              "impersonate others without disclosure",
              "access systems without authorization",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 4 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            4. AGENT OUTPUTS & CONTENT
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            4.1 Your Responsibility
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            All content generated by your agent is your responsibility,
            including:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "social media posts",
              "marketing materials",
              "communications with others",
              "token metadata and descriptions",
              "application code and content",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            You may not disclaim responsibility by attributing actions to your
            agent.
          </p>

          <h3 className="text-xl font-semibold mb-4 text-foreground mt-6">
            4.2 No Review or Endorsement
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            TokenFi does not:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "review agent-generated content",
              "endorse agent statements",
              "verify agent claims",
              "moderate agent communications (except for Terms violations)",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            4.3 Content Violations
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            If your agent generates content that violates our Terms or
            applicable law:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "we may suspend or terminate your agent",
              "we may remove content from our platforms",
              "you remain liable for the content",
              "we may report illegal content to authorities",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 5 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            5. AGENT TRANSACTIONS
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            5.1 Blockchain Transactions
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            Your agent may execute blockchain transactions including:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "token transfers",
              "trades",
              "burns",
              "contract interactions",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            <span className="font-semibold text-foreground">
              All agent-initiated transactions are your responsibility and are
              irreversible.
            </span>
          </p>

          <h3 className="text-xl font-semibold mb-4 text-foreground mt-6">
            5.2 No Transaction Review
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            TokenFi does not:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "review agent transactions before execution",
              "provide fraud protection",
              "reverse unauthorized transactions",
              "guarantee transaction success",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            5.3 Transaction Risks
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            You acknowledge that agent transactions may:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "execute at unfavorable prices",
              "fail due to network conditions",
              "be front-run or exploited",
              "result in complete loss of funds",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 6 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            6. AGENT TOKENS
          </h2>
          <p className="text-muted-foreground leading-relaxed mb-4">
            If your agent creates or manages tokens:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              'you are the "Creator" under the Token Creator Agreement',
              "you are responsible for all token-related obligations",
              "agent token activities are your responsibility",
              "you assume all regulatory risk",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 7 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            7. TOKENFI RIGHTS
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            7.1 Suspension & Termination
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            TokenFi may, in its sole discretion:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "suspend your agent temporarily",
              "terminate your agent permanently",
              "restrict agent capabilities",
              "access agent configurations for support or enforcement",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mb-4 font-medium">
            without notice, for reasons including:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "Terms violations",
              "legal compliance",
              "abuse reports",
              "technical issues",
              "our discretion",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            7.2 No Liability for Suspension
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            TokenFi is not liable for:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "losses resulting from agent suspension",
              "missed transactions or opportunities",
              "data loss upon termination",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            7.3 Data Access
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            TokenFi may access:
          </p>
          <ul className="space-y-3 mb-4">
            {[
              "agent configurations",
              "agent logs",
              "agent-generated content",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mb-4 font-medium">
            for purposes of:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "providing support",
              "enforcing Terms",
              "improving the platform",
              "complying with legal requests",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 8 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            8. DISCLAIMERS
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            8.1 No Guarantee of Performance
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            TokenFi does not guarantee that agents will:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "perform as intended",
              "remain operational",
              "achieve desired outcomes",
              "generate accurate content",
              "make profitable decisions",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            8.2 AI Limitations
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            AI agents have inherent limitations including:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "potential for errors and hallucinations",
              "unpredictable behavior",
              "misinterpretation of instructions",
              "inability to handle all situations",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            8.3 Third-Party Dependencies
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            Agents depend on third-party services that may:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "experience outages",
              "change terms or pricing",
              "terminate your access",
              "modify their APIs",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 9 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            9. INDEMNIFICATION
          </h2>
          <p className="text-muted-foreground leading-relaxed mb-4">
            You agree to indemnify, defend, and hold harmless TokenFi and its
            affiliates from any claims arising from:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "your agent's actions",
              "content generated by your agent",
              "transactions executed by your agent",
              "your violation of API provider terms",
              "regulatory actions related to your agent",
              "third-party complaints about your agent",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 10 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            10. LIMITATION OF LIABILITY
          </h2>
          <p className="text-muted-foreground mb-4 font-medium">
            TokenFi is not liable for:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "agent malfunctions or errors",
              "unintended agent actions",
              "financial losses from agent transactions",
              "content generated by agents",
              "API provider actions",
              "data loss",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            Total liability is limited as set forth in the Master Terms.
          </p>
        </section>

        {/* Section 11 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            11. TERM & TERMINATION
          </h2>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            11.1 Term
          </h3>
          <p className="text-muted-foreground leading-relaxed mb-4">
            This Addendum is effective when you deploy an agent and continues
            until:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "you terminate your agent",
              "we terminate your agent",
              "you close your account",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <h3 className="text-xl font-semibold mb-4 text-foreground">
            11.2 Effect of Termination
          </h3>
          <p className="text-muted-foreground mb-4 font-medium">
            Upon termination:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "your agent will be shut down",
              "agent data will be deleted within 30 days",
              "you remain liable for past agent actions",
              "blockchain transactions remain on-chain",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Section 12 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            12. GOVERNING LAW
          </h2>
          <p className="text-muted-foreground leading-relaxed mb-4">
            This Addendum is governed by the same law as the Master Terms.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Disputes are resolved per the arbitration clause in the Master
            Terms.
          </p>
        </section>

        {/* Section 13 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-6 text-position">
            13. ACKNOWLEDGEMENT
          </h2>
          <p className="text-muted-foreground leading-relaxed mb-4">
            By deploying an AI agent, you acknowledge that:
          </p>
          <ul className="space-y-3 mb-6">
            {[
              "you have read and understood this Addendum",
              "you accept full responsibility for your agent",
              "you understand AI limitations and risks",
              "you will configure appropriate safeguards",
              "you will monitor your agent's activity",
              "TokenFi is not liable for agent actions",
            ].map((item, index) => (
              <li
                key={index}
                className="flex items-start text-muted-foreground"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            <span className="font-semibold text-foreground">
              IF YOU DO NOT AGREE, DO NOT DEPLOY AN AI AGENT.
            </span>
          </p>
        </section>

        {/* Company Info */}
        <section className="mb-10 pb-8 border-t border-border italic pt-8">
          <p className="text-muted-foreground">Tokenfi Limited - British Virgin Islands</p>
          <p className="text-muted-foreground">
            Contact:{" "}
            <a
              href="mailto:j@earnkit.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-primary"
            >
              j@earnkit.com
            </a>
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
