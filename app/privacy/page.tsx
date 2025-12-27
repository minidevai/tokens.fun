"use client";

import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Navbar />
      
      <main className="max-w-4xl mx-auto px-4 py-12">
        <h1 className="text-4xl font-bold mb-2">Privacy Policy</h1>
        <p className="text-gray-500 mb-8">Last Updated: December 26, 2025</p>
        
        <div className="prose prose-gray max-w-none">
          <p className="text-lg text-gray-700 mb-6">
            This Privacy Policy (&quot;Policy&quot;) explains how TokenFi Inc., a Delaware corporation (&quot;TokenFi,&quot; &quot;we,&quot; &quot;us,&quot; or &quot;our&quot;), collects, uses, discloses, and protects information in connection with your use of our products and services, including tokens.fun and Minidev (collectively, the &quot;Platforms&quot;).
          </p>
          
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 mb-8">
            <p className="text-blue-800 text-sm font-medium">
              By accessing or using the Platforms, you acknowledge that you have read and understood this Policy.
            </p>
          </div>

          {/* Section 1 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">1. SCOPE</h2>
            <p className="mb-4">This Policy applies to information collected through:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>our websites and applications;</li>
              <li>wallet connections and interactions;</li>
              <li>analytics and telemetry;</li>
              <li>communications with us.</li>
            </ul>
            <p className="mb-2">This Policy does not apply to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>public blockchain data recorded on decentralized networks;</li>
              <li>third-party websites, wallets, protocols, or services (e.g., Uniswap, Clanker, Farcaster).</li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">2. INFORMATION WE COLLECT</h2>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.1 Information You Provide</h3>
            <p className="mb-2">We may collect information you voluntarily provide, including:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>email address;</li>
              <li>username or display name;</li>
              <li>messages, feedback, or support requests;</li>
              <li>other information you choose to provide.</li>
            </ul>
            <p className="text-gray-600 italic">You are not required to provide real names to use the Platforms.</p>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.2 Wallet & Blockchain Information</h3>
            <p className="mb-2">When you connect a wallet or interact with blockchain features, we may collect:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>public wallet addresses;</li>
              <li>blockchain network identifiers;</li>
              <li>transaction hashes initiated through our interfaces.</li>
            </ul>
            <div className="bg-green-50 border border-green-200 rounded-xl p-3 mb-4">
              <p className="text-green-800 text-sm font-medium">We do not collect private keys, seed phrases, or signing credentials.</p>
            </div>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.3 Automatically Collected Information</h3>
            <p className="mb-2">We may automatically collect certain information, including:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>IP address;</li>
              <li>device type, browser, and operating system;</li>
              <li>usage data (pages viewed, actions taken);</li>
              <li>timestamps and system logs.</li>
            </ul>
            <p className="text-gray-600">This information is used for security, analytics, and platform improvement.</p>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.4 Cookies & Similar Technologies</h3>
            <p className="mb-2">We may use cookies, local storage, or similar technologies to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>remember preferences;</li>
              <li>improve performance;</li>
              <li>understand usage patterns.</li>
            </ul>
            <p className="text-gray-600">You can control cookies through your browser settings.</p>
          </section>

          {/* Section 3 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">3. HOW WE USE INFORMATION</h2>
            <p className="mb-4">We use information to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>operate and maintain the Platforms;</li>
              <li>enable wallet connections and user interactions;</li>
              <li>improve features, performance, and user experience;</li>
              <li>monitor security, prevent abuse, and debug issues;</li>
              <li>communicate updates, notices, or responses;</li>
              <li>comply with legal obligations.</li>
            </ul>
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
              <p className="text-blue-800 text-sm font-medium">We do not sell personal data.</p>
            </div>
          </section>

          {/* Section 4 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">4. LEGAL BASES FOR PROCESSING</h2>
            <p className="mb-4">Where applicable (including under GDPR or India&apos;s DPDP Act), we process personal data based on:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>your consent;</li>
              <li>performance of a contract;</li>
              <li>legitimate interests (e.g., security, analytics);</li>
              <li>compliance with legal obligations.</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">5. DISCLOSURE OF INFORMATION</h2>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.1 Service Providers</h3>
            <p className="mb-2">We may share information with third-party service providers that assist us with:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>hosting and infrastructure;</li>
              <li>analytics and monitoring;</li>
              <li>customer support tools.</li>
            </ul>
            <p className="text-gray-600">These providers are contractually restricted from using information for other purposes.</p>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.2 Legal & Regulatory Disclosures</h3>
            <p className="mb-2">We may disclose information if required to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>comply with law, regulation, or legal process;</li>
              <li>respond to lawful requests from authorities;</li>
              <li>protect the rights, safety, or integrity of TokenFi or others.</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.3 Business Transfers</h3>
            <p className="text-gray-700">If TokenFi Inc. is involved in a merger, acquisition, reorganization, or asset sale, information may be transferred as part of that transaction.</p>
          </section>

          {/* Section 6 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">6. BLOCKCHAIN DATA DISCLAIMER</h2>
            <div className="bg-yellow-50 border border-yellow-200 rounded-2xl p-4">
              <p className="text-yellow-800 font-medium mb-2">Blockchain networks are public by design.</p>
              <p className="text-yellow-700 mb-2">Information recorded on public blockchains:</p>
              <ul className="list-disc list-inside space-y-1 text-yellow-700">
                <li>is not controlled by TokenFi;</li>
                <li>cannot be modified or deleted by us;</li>
                <li>falls outside the scope of this Policy.</li>
              </ul>
            </div>
          </section>

          {/* Section 7 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">7. DATA RETENTION</h2>
            <p className="mb-4">We retain personal data only for as long as:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>necessary for the purposes described in this Policy;</li>
              <li>required by law;</li>
              <li>reasonably necessary for security, dispute resolution, or enforcement.</li>
            </ul>
            <p className="text-gray-600">Aggregated or anonymized data may be retained indefinitely.</p>
          </section>

          {/* Section 8 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">8. DATA SECURITY</h2>
            <p className="mb-4">We implement reasonable technical and organizational measures to protect information.</p>
            <p className="mb-2">However:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>no system is completely secure;</li>
              <li>we cannot guarantee absolute security.</li>
            </ul>
            <p className="text-gray-600 italic">You use the Platforms at your own risk.</p>
          </section>

          {/* Section 9 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">9. YOUR RIGHTS</h2>
            <p className="mb-4">Depending on your jurisdiction, you may have rights to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>access your personal data;</li>
              <li>correct inaccurate data;</li>
              <li>request deletion;</li>
              <li>restrict or object to processing;</li>
              <li>withdraw consent.</li>
            </ul>
            <p className="mb-4 text-gray-600">Requests may be subject to legal and technical limitations.</p>
            <div className="bg-gray-100 rounded-xl p-4">
              <p className="text-gray-700">To exercise your rights, contact us at: <a href="mailto:j@earnkit.com" className="text-primary font-medium hover:underline">j@earnkit.com</a></p>
            </div>
          </section>

          {/* Section 10 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">10. INTERNATIONAL DATA TRANSFERS</h2>
            <p className="mb-4">Your information may be processed in jurisdictions other than your own, including the United States and India.</p>
            <p className="text-gray-600">We take reasonable steps to ensure appropriate safeguards where required.</p>
          </section>

          {/* Section 11 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">11. CHILDREN&apos;S PRIVACY</h2>
            <p className="mb-4">The Platforms are not intended for individuals under 18 years of age.</p>
            <p className="text-gray-600">We do not knowingly collect personal data from children.</p>
          </section>

          {/* Section 12 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">12. THIRD-PARTY LINKS</h2>
            <p className="mb-4">The Platforms may contain links to third-party websites or services.</p>
            <p className="text-gray-600">We are not responsible for their privacy practices.</p>
          </section>

          {/* Section 13 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">13. CHANGES TO THIS POLICY</h2>
            <p className="mb-4">We may update this Policy from time to time.</p>
            <p className="text-gray-600">Changes will be reflected by updating the &quot;Last Updated&quot; date. Continued use of the Platforms constitutes acceptance of the revised Policy.</p>
          </section>

          {/* Section 14 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">14. CONTACT INFORMATION</h2>
            <div className="bg-gray-100 rounded-2xl p-6">
              <p className="mb-2">If you have questions or concerns about this Policy, contact:</p>
              <p className="font-semibold">TokenFi Inc.</p>
              <p><a href="mailto:j@earnkit.com" className="text-primary hover:underline">j@earnkit.com</a></p>
            </div>
          </section>

          {/* Section 15 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">15. RELATIONSHIP TO OTHER TERMS</h2>
            <p className="mb-4">This Policy supplements:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>TokenFi Inc. Terms & Conditions;</li>
              <li>Risk Disclosure;</li>
              <li>Token Creator Agreement.</li>
            </ul>
            <p className="text-gray-600">In the event of a conflict, the Terms & Conditions govern contractual matters.</p>
          </section>
        </div>
      </main>
      
      <Footer />
    </div>
  );
}
