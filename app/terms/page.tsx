"use client";

import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-bg text-text">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 py-16 md:py-24">
        {/* Header Section */}
        <div className="mb-12">
          <h1 className="text-4xl md:text-5xl font-bold mb-3 font-title">
            Terms & Conditions
          </h1>
          <p className="text-text-subtle text-sm">
            Last Updated: December 25, 2025
          </p>
        </div>

        {/* Introduction */}
        <div className="mb-12 pb-8 border-b border-border">
          <p className="text-text-muted leading-relaxed mb-4">
            These Terms & Conditions (&quot;Terms&quot; or
            &quot;Agreement&quot;) govern your access to and use of all products
            and services operated by <strong>TokenFi Inc.</strong>, a Delaware
            corporation (&quot;TokenFi,&quot; &quot;we,&quot; &quot;us,&quot; or
            &quot;our&quot;), including but not limited to tokens.fun and
            Minidev (collectively, the &quot;Platforms&quot;).
          </p>
          <p className="text-text-muted leading-relaxed">
            By accessing or using any Platform, you agree to be bound by these
            Terms. If you do not agree, you must not use the Platforms.
          </p>
        </div>

        {/* Section 1 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            1. Structure of These Terms
          </h2>
          <p className="text-text-muted leading-relaxed">
            Certain Platforms are subject to product-specific addenda
            (&quot;Product Addenda&quot;). In the event of any conflict between
            these Terms and a Product Addendum, the Product Addendum shall
            prevail only with respect to that Platform.
          </p>
        </section>

        {/* Section 2 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            2. Nature of the Platforms (Non-Custodial Disclosure)
          </h2>

          <h3 className="text-lg font-semibold mb-3 text-text">
            2.1 Software-Only Interface
          </h3>
          <p className="text-text-muted leading-relaxed mb-3">
            The Platforms provide non-custodial software interfaces that allow
            users to interact with third-party decentralized protocols and smart
            contracts.
          </p>
          <p className="text-text-muted mb-2">TokenFi does not:</p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>custody digital assets</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>hold private keys or seed phrases</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>execute, settle, or reverse transactions</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>operate an exchange or trading venue</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>control liquidity, pricing, or token supply</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed mb-6">
            All blockchain transactions occur directly between users and
            third-party protocols.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            2.2 No Financial Institution
          </h3>
          <p className="text-text-muted mb-2">TokenFi is not:</p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>an exchange</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>a broker or dealer</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>an investment adviser</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>a bank or payment processor</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed">
            Nothing on the Platforms constitutes financial, legal, or tax
            advice.
          </p>
        </section>

        {/* Section 3 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            3. Third-Party Protocols & Fees
          </h2>

          <h3 className="text-lg font-semibold mb-3 text-text">
            3.1 Protocol Integrations
          </h3>
          <p className="text-text-muted leading-relaxed mb-3">
            The Platforms may integrate with third-party decentralized
            protocols, including but not limited to:
          </p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>Clanker SDK</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>Uniswap (including Uniswap v4 pools)</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>public blockchains like Base, Monad and Solana</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed mb-6">
            TokenFi does not deploy, audit, operate, or control these protocols.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            3.2 Fees & Revenue Splits
          </h3>
          <p className="text-text-muted leading-relaxed mb-3">
            Certain interactions may generate protocol-level fees (e.g., Uniswap
            pool fees). You acknowledge that:
          </p>
          <ul className="space-y-2">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                fees are enforced by smart contracts or third-party protocols
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                fees may be split between Clanker, Minidev, and token creators
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                TokenFi does not guarantee fee amounts, timing, or availability
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                protocol upgrades or governance may alter fee mechanics without
                notice
              </span>
            </li>
          </ul>
        </section>

        {/* Section 4 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            4. Eligibility
          </h2>
          <p className="text-text-muted mb-2">
            You represent and warrant that:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>you are at least 18 years old</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>you are legally permitted to use the Platforms</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>your use does not violate applicable law</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed">
            TokenFi may restrict or terminate access at any time.
          </p>
        </section>

        {/* Section 5 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            5. No Investment Advice; No Securities Representation
          </h2>
          <p className="text-text-muted mb-2">TokenFi does not:</p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>recommend tokens or strategies</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>represent that any token is not a security</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>guarantee utility, value, or performance</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed">
            Token classification depends on user conduct and jurisdiction. You
            assume all regulatory and compliance risk.
          </p>
        </section>

        {/* Section 6 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            6. User Responsibilities
          </h2>
          <p className="text-text-muted mb-2">
            You are solely responsible for:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>your wallet security</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>reviewing smart contracts you interact with</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>complying with laws applicable to you</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>losses resulting from your actions</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed">
            Blockchain transactions are irreversible.
          </p>
        </section>

        {/* Section 7 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            7. Prohibited Activities
          </h2>
          <p className="text-text-muted mb-2">
            You may not use the Platforms to:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>violate any law or regulation</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>engage in fraud, deception, or misrepresentation</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>launder money or finance unlawful activity</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>exploit vulnerabilities or misuse the Platforms</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>infringe intellectual property or privacy rights</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed">
            TokenFi may restrict access for violations.
          </p>
        </section>

        {/* Section 8 - Important callout */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            8. Compliance, Sanctions & Unlawful Use
          </h2>
          <div className="bg-bg-secondary border border-border rounded-xl p-6 mb-4">
            <p className="text-text-muted leading-relaxed mb-3">
              The Platforms are provided as non-custodial software interfaces
              only. TokenFi does not provide custodial services, process fiat
              currency, or execute transactions on behalf of users. Accordingly,
              TokenFi does not conduct customer due diligence, identity
              verification, or transaction monitoring.
            </p>
          </div>
          <p className="text-text-muted mb-2">
            You represent and warrant that:
          </p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>you are not subject to economic or trade sanctions</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                you are not located in, incorporated in, or a resident of any
                sanctioned jurisdiction
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                you are not using the Platforms for money laundering, terrorist
                financing, or unlawful purposes
              </span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed mb-3">
            TokenFi reserves the right, in its sole discretion, to restrict or
            block access to the Platforms, limit functionality, comply with
            applicable sanctions, laws, or lawful requests, and cooperate with
            law enforcement or regulatory authorities.
          </p>
          <p className="text-text-muted leading-relaxed">
            Nothing in these Terms obligates TokenFi to monitor transactions,
            identify users, or report activity, except where required by law.
          </p>
        </section>

        {/* Section 9 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            9. Intellectual Property
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            All Platform software, interfaces, branding, and content (excluding
            user-generated content) are owned by TokenFi or its licensors.
          </p>
          <p className="text-text-muted leading-relaxed">
            You are granted a limited, revocable, non-transferable license to
            use the Platforms for lawful purposes.
          </p>
        </section>

        {/* Section 10 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            10. Termination
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            TokenFi may suspend or terminate access to the Platforms at any
            time.
          </p>
          <p className="text-text-muted mb-2">
            Because the Platforms are non-custodial:
          </p>
          <ul className="space-y-2">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>TokenFi cannot seize or control your assets</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>termination affects interface access only</span>
            </li>
          </ul>
        </section>

        {/* Section 11 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            11. Disclaimers
          </h2>
          <div className="bg-bg-tertiary border border-border rounded-xl p-6">
            <p className="text-text font-semibold mb-3">
              THE PLATFORMS ARE PROVIDED &quot;AS IS&quot; AND &quot;AS
              AVAILABLE.&quot;
            </p>
            <p className="text-text-muted mb-2">
              TOKENFI DISCLAIMS ALL WARRANTIES, INCLUDING:
            </p>
            <ul className="space-y-2 mb-3">
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>merchantability</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>fitness for a particular purpose</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>non-infringement</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>accuracy or availability</span>
              </li>
            </ul>
            <p className="text-text-muted">Use is at your own risk.</p>
          </div>
        </section>

        {/* Section 12 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            12. Limitation of Liability
          </h2>
          <p className="text-text-muted mb-2">
            To the maximum extent permitted by law:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                TokenFi is not liable for indirect, incidental, or consequential
                damages
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                TokenFi is not liable for loss of funds, profits, or data
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                TokenFi is not liable for third-party protocol failures
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                Total liability shall not exceed fees paid to TokenFi in the
                preceding 12 months, if any
              </span>
            </li>
          </ul>
        </section>

        {/* Section 13 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            13. Indemnification
          </h2>
          <p className="text-text-muted leading-relaxed mb-2">
            You agree to indemnify and hold harmless TokenFi, its affiliates,
            officers, employees, and agents from claims arising from:
          </p>
          <ul className="space-y-2">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>your use of the Platforms</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>violations of these Terms</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>interactions with third-party protocols</span>
            </li>
          </ul>
        </section>

        {/* Section 14 - Critical */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            14. Dispute Resolution & Arbitration
          </h2>

          <h3 className="text-lg font-semibold mb-3 text-text">
            14.1 Mandatory Pre-Arbitration Resolution
          </h3>
          <p className="text-text-muted leading-relaxed mb-6">
            You agree to first notify TokenFi of any dispute and engage in
            good-faith efforts to resolve it. If unresolved within ninety (90)
            days, either party may initiate arbitration.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            14.2 Binding Arbitration
          </h3>
          <div className="bg-bg-secondary border-l-4 border-primary rounded-r-xl p-6 mb-4">
            <p className="text-text-muted leading-relaxed mb-3">
              All disputes arising out of or relating to these Terms or the
              Platforms shall be resolved exclusively by final and binding
              arbitration.
            </p>
            <ul className="space-y-2">
              <li className="flex items-start text-text-muted">
                <span className="font-semibold mr-2">Institution:</span>
                <span>Gujarat Chamber of Commerce & Industries (GCCI)</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="font-semibold mr-2">Rules:</span>
                <span>GCCI Arbitration Rules (incorporated by reference)</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="font-semibold mr-2">Seat / Legal Place:</span>
                <span>Ahmedabad, India</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="font-semibold mr-2">Language:</span>
                <span>English</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="font-semibold mr-2">Arbitrator:</span>
                <span>Sole arbitrator appointed per GCCI bye-laws</span>
              </li>
            </ul>
          </div>

          <h3 className="text-lg font-semibold mb-3 text-text">14.3 Waivers</h3>
          <p className="text-text-muted mb-2">You waive:</p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>court proceedings</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>jury trials</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>class or representative actions</span>
            </li>
          </ul>
          <p className="text-text-muted leading-relaxed mb-6">
            Arbitration is confidential, except as required to enforce an award
            or comply with law.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            14.4 Governing Law
          </h3>
          <p className="text-text-muted leading-relaxed">
            These Terms are governed by the laws of India, and the Arbitration
            and Conciliation Act, 1996.
          </p>
        </section>

        {/* Section 15 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">15. General</h2>
          <ul className="space-y-2">
            <li className="flex items-start text-text-muted">
              <span className="font-semibold mr-2">Severability:</span>
              <span>
                Invalid provisions are severed without affecting the rest
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="font-semibold mr-2">Assignment:</span>
              <span>TokenFi may assign these Terms freely</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="font-semibold mr-2">
                Electronic Communications:
              </span>
              <span>You consent to electronic notices</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="font-semibold mr-2">Entire Agreement:</span>
              <span>
                These Terms, together with Product Addenda, Risk Disclosure,
                Privacy Policy, and Token Creator Agreement, constitute the
                entire agreement
              </span>
            </li>
          </ul>
        </section>

        {/* Section 16 - Final acknowledgement */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            16. Acknowledgement
          </h2>
          <div className="bg-bg-secondary border border-border rounded-xl p-6">
            <p className="text-text-muted leading-relaxed mb-3">
              By using the Platforms, you acknowledge that:
            </p>
            <ul className="space-y-2 mb-4">
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>you understand and accept these Terms</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>arbitration is the exclusive dispute forum</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>you assume all risks associated with digital assets</span>
              </li>
            </ul>
            <p className="text-text font-semibold">
              If you do not agree, do not use the Platforms.
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
