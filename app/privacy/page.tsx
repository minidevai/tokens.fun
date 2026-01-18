"use client";

import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-bg text-text">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 py-16 md:py-24">
        {/* Header Section */}
        <div className="mb-12">
          <h1 className="text-4xl md:text-5xl font-bold mb-3 font-title">
            Privacy Policy
          </h1>
          <p className="text-text-muted text-md">
            Last Updated: December 26, 2025
          </p>
        </div>

        {/* Introduction */}
        <div className="mb-12 pb-8 border-b border-border">
          <p className="text-text-muted leading-relaxed mb-4">
            This Privacy Policy (&quot;
            <span className="text-text font-semibold">Policy</span>&quot;)
            explains how{" "}
            <strong className="text-text font-semibold">TokenFi Inc.</strong>, a
            Delaware corporation (&quot;
            <span className="text-text font-semibold">TokenFi</span>,&quot;
            &quot;<span className="text-text font-semibold">we</span>,&quot;
            &quot;<span className="text-text font-semibold">us</span>,&quot; or
            &quot;<span className="text-text font-semibold">our</span>&quot;),
            collects, uses, discloses, and protects information in connection
            with your use of our products and services, including{" "}
            <span className="text-text font-semibold">tokens.fun</span> and{" "}
            <span className="text-text font-semibold">Minidev</span>{" "}
            (collectively, the &quot;
            <span className="text-text font-semibold">Platforms</span>&quot;).
          </p>
          <div className="bg-bg-secondary border border-border rounded-xl p-4">
            <p className="text-text-muted text-sm font-medium">
              By accessing or using the Platforms, you acknowledge that you have
              read and understood this Policy.
            </p>
          </div>
        </div>

        {/* Section 1 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">1. Scope</h2>
          <p className="text-text-muted mb-2">
            This Policy applies to information collected through:
          </p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>our websites and applications</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>wallet connections and interactions</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>analytics and telemetry</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>communications with us</span>
            </li>
          </ul>
          <p className="text-text-muted mb-2">
            This Policy does{" "}
            <span className="text-text font-semibold">not</span> apply to:
          </p>
          <ul className="space-y-2">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                public blockchain data recorded on decentralized networks
              </span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                third-party websites, wallets, protocols, or services (e.g.,
                Uniswap, Clanker, Farcaster)
              </span>
            </li>
          </ul>
        </section>

        {/* Section 2 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            2. Information We Collect
          </h2>

          <h3 className="text-lg font-semibold mb-3 text-text">
            2.1 Information You Provide
          </h3>
          <p className="text-text-muted mb-2">
            We may collect information you voluntarily provide, including:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>email address</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>username or display name</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>messages, feedback, or support requests</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>other information you choose to provide</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm italic mb-6">
            You are not required to provide real names to use the Platforms.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            2.2 Wallet & Blockchain Information
          </h3>
          <p className="text-text-muted mb-2">
            When you connect a wallet or interact with blockchain features, we
            may collect:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>public wallet addresses</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>blockchain network identifiers</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>transaction hashes initiated through our interfaces</span>
            </li>
          </ul>
          <div className="bg-bg-secondary border-l-4 border-primary rounded-r-xl p-4 mb-6">
            <p className="text-text font-semibold text-sm">
              We do not collect private keys, seed phrases, or signing
              credentials.
            </p>
          </div>

          <h3 className="text-lg font-semibold mb-3 text-text">
            2.3 Automatically Collected Information
          </h3>
          <p className="text-text-muted mb-2">
            We may automatically collect certain information, including:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>IP address</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>device type, browser, and operating system</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>usage data (pages viewed, actions taken)</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>timestamps and system logs</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm mb-6">
            This information is used for security, analytics, and platform
            improvement.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            2.4 Cookies & Similar Technologies
          </h3>
          <p className="text-text-muted mb-2">
            We may use cookies, local storage, or similar technologies to:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>remember preferences</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>improve performance</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>understand usage patterns</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm">
            You can control cookies through your browser settings.
          </p>
        </section>

        {/* Section 3 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            3. How We Use Information
          </h2>
          <p className="text-text-muted mb-2">We use information to:</p>
          <ul className="space-y-2 mb-4">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>operate and maintain the Platforms</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>enable wallet connections and user interactions</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>improve features, performance, and user experience</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>monitor security, prevent abuse, and debug issues</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>communicate updates, notices, or responses</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>comply with legal obligations</span>
            </li>
          </ul>
          <div className="bg-bg-secondary border border-border rounded-xl p-4">
            <p className="text-text text-sm">
              We do <span className="text-text font-bold">not</span> sell
              personal data.
            </p>
          </div>
        </section>

        {/* Section 4 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            4. Legal Bases for Processing
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            Where applicable (including under GDPR or India&apos;s DPDP Act), we
            process personal data based on:
          </p>
          <ul className="space-y-2">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>your consent</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>performance of a contract</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>legitimate interests (e.g., security, analytics)</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>compliance with legal obligations</span>
            </li>
          </ul>
        </section>

        {/* Section 5 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            5. Disclosure of Information
          </h2>

          <h3 className="text-lg font-semibold mb-3 text-text">
            5.1 Service Providers
          </h3>
          <p className="text-text-muted mb-2">
            We may share information with third-party service providers that
            assist us with:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>hosting and infrastructure</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>analytics and monitoring</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>customer support tools</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm mb-6">
            These providers are contractually restricted from using information
            for other purposes.
          </p>

          <h3 className="text-lg font-semibold mb-3 text-text">
            5.2 Legal & Regulatory Disclosures
          </h3>
          <p className="text-text-muted mb-2">
            We may disclose information if required to:
          </p>
          <ul className="space-y-2 mb-6">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>comply with law, regulation, or legal process</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>respond to lawful requests from authorities</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                protect the rights, safety, or integrity of TokenFi or others
              </span>
            </li>
          </ul>

          <h3 className="text-lg font-semibold mb-3 text-text">
            5.3 Business Transfers
          </h3>
          <p className="text-text-muted leading-relaxed">
            If TokenFi Inc. is involved in a merger, acquisition,
            reorganization, or asset sale, information may be transferred as
            part of that transaction.
          </p>
        </section>

        {/* Section 6 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            6. Blockchain Data Disclaimer
          </h2>
          <div className="bg-bg">
            <p className="text-text-muted mb-3">
              Blockchain networks are{" "}
              <span className="text-text font-semibold">public by design</span>.
            </p>
            <p className="text-text-muted mb-2">
              Information recorded on public blockchains:
            </p>
            <ul className="space-y-2">
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>is not controlled by TokenFi</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>cannot be modified or deleted by us</span>
              </li>
              <li className="flex items-start text-text-muted">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
                <span>falls outside the scope of this Policy</span>
              </li>
            </ul>
          </div>
        </section>

        {/* Section 7 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            7. Data Retention
          </h2>
          <p className="text-text-muted mb-2">
            We retain personal data only for as long as:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>necessary for the purposes described in this Policy</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>required by law</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>
                reasonably necessary for security, dispute resolution, or
                enforcement
              </span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm">
            Aggregated or anonymized data may be retained indefinitely.
          </p>
        </section>

        {/* Section 8 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            8. Data Security
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            We implement reasonable technical and organizational measures to
            protect information.
          </p>
          <p className="text-text-muted mb-2">However:</p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>no system is completely secure</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>we cannot guarantee absolute security</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm italic">
            You use the Platforms at your own risk.
          </p>
        </section>

        {/* Section 9 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            9. Your Rights
          </h2>
          <p className="text-text-muted mb-2">
            Depending on your jurisdiction, you may have rights to:
          </p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>access your personal data</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>correct inaccurate data</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>request deletion</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>restrict or object to processing</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>withdraw consent</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm mb-4">
            Requests may be subject to legal and technical limitations.
          </p>
          <div className="bg-bg-secondary border border-border rounded-xl p-4">
            <p className="text-text-muted">
              To exercise your rights, contact us at:{" "}
              <a
                href="mailto:j@earnkit.com"
                className="text-primary font-semibold hover:underline"
              >
                j@earnkit.com
              </a>
            </p>
          </div>
        </section>

        {/* Section 10 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            10. International Data Transfers
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            Your information may be processed in jurisdictions other than your
            own, including the United States and India.
          </p>
          <p className="text-text-subtle text-sm">
            We take reasonable steps to ensure appropriate safeguards where
            required.
          </p>
        </section>

        {/* Section 11 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            11. Children&apos;s Privacy
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            The Platforms are{" "}
            <span className="text-text font-semibold">
              not intended for individuals under 18 years of age
            </span>
            .
          </p>
          <p className="text-text-subtle text-sm">
            We do not knowingly collect personal data from children.
          </p>
        </section>

        {/* Section 12 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            12. Third-Party Links
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            The Platforms may contain links to third-party websites or services.
          </p>
          <p className="text-text-subtle text-sm">
            We are{" "}
            <span className="text-text font-semibold">not responsible</span> for
            their privacy practices.
          </p>
        </section>

        {/* Section 13 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            13. Changes to This Policy
          </h2>
          <p className="text-text-muted leading-relaxed mb-3">
            We may update this Policy from time to time.
          </p>
          <p className="text-text-subtle text-sm">
            Changes will be reflected by updating the &quot;Last Updated&quot;
            date. Continued use of the Platforms constitutes acceptance of the
            revised Policy.
          </p>
        </section>

        {/* Section 14 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            14. Contact Information
          </h2>
          <div className="bg-bg-secondary border border-border rounded-xl p-6">
            <p className="text-text-muted mb-3">
              If you have questions or concerns about this Policy, contact:
            </p>
            <p className="text-text font-semibold mb-1">TokenFi Inc.</p>
            <a
              href="mailto:j@earnkit.com"
              className="text-primary font-semibold hover:underline"
            >
              j@earnkit.com
            </a>
          </div>
        </section>

        {/* Section 15 */}
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-position">
            15. Relationship to Other Terms
          </h2>
          <p className="text-text-muted mb-2">This Policy supplements:</p>
          <ul className="space-y-2 mb-3">
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>TokenFi Inc. Terms & Conditions</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>Risk Disclosure</span>
            </li>
            <li className="flex items-start text-text-muted">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary mt-2 mr-3 flex-shrink-0"></span>
              <span>Token Creator Agreement</span>
            </li>
          </ul>
          <p className="text-text-subtle text-sm">
            In the event of a conflict, the{" "}
            <span className="text-text font-semibold">Terms & Conditions</span>{" "}
            govern contractual matters.
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
