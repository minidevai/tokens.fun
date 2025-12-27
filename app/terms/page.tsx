"use client";

import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Navbar />
      
      <main className="max-w-4xl mx-auto px-4 py-12">
        <h1 className="text-4xl font-bold mb-2">Token Creator Agreement</h1>
        <p className="text-gray-500 mb-8">Last Updated: December 25, 2025</p>
        
        <div className="prose prose-gray max-w-none">
          <p className="text-lg text-gray-700 mb-6">
            This Token Creator Agreement (&quot;Agreement&quot;) is entered into by and between:
          </p>
          
          <p className="mb-4">
            <strong>TokenFi Inc.</strong>, a Delaware corporation, together with its products tokens.fun and Minidev (collectively, &quot;TokenFi,&quot; &quot;we,&quot; &quot;us&quot;), and
          </p>
          
          <p className="mb-6">
            <strong>You</strong>, the individual or entity creating, deploying, or publishing a token using the tokens.fun platform (&quot;Creator,&quot; &quot;you&quot;).
          </p>
          
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 mb-8">
            <p className="text-blue-800 text-sm">
              This Agreement supplements and forms part of the TokenFi Inc. Terms & Conditions (&quot;Master Terms&quot;). In the event of any conflict, this Agreement shall prevail with respect to token creation and creator obligations.
            </p>
            <p className="text-blue-800 text-sm mt-2 font-medium">
              By creating, deploying, or publishing a token using tokens.fun, you agree to be bound by this Agreement.
            </p>
          </div>

          {/* Section 1 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">1. SCOPE</h2>
            <p className="mb-4">This Agreement applies to any ERC-20 token or similar digital asset created, configured, deployed, or published by you using:</p>
            <ul className="list-disc list-inside mb-4 space-y-1 text-gray-700">
              <li>tokens.fun</li>
              <li>the Clanker SDK</li>
              <li>any integrated smart contracts, interfaces, or tooling</li>
            </ul>
            <p>Each such token is referred to as a &quot;Token&quot;.</p>
          </section>

          {/* Section 2 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">2. ROLE OF TOKENFI (NO ISSUER / NO CONTROL)</h2>
            <p className="mb-4">You expressly acknowledge and agree that:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>TokenFi is not the issuer, promoter, or sponsor of your Token</li>
              <li>TokenFi does not control token supply, pricing, liquidity, or distribution</li>
              <li>TokenFi does not market or endorse your Token</li>
              <li>TokenFi provides non-custodial software tools only</li>
              <li>All decisions, representations, and consequences relating to your Token are solely your responsibility</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">3. CREATOR REPRESENTATIONS & WARRANTIES</h2>
            <p className="mb-4">You represent, warrant, and covenant that:</p>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.1 Authority</h3>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>You have full legal authority to create and deploy the Token</li>
              <li>You are not acting on behalf of an undisclosed third party</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.2 Intellectual Property</h3>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>You own or have valid rights to all names, branding, logos, metadata, and content associated with the Token</li>
              <li>The Token does not infringe any intellectual property, publicity, or privacy rights</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.3 No Misrepresentation</h3>
            <p className="mb-2">You will not:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>represent the Token as an investment, security, or profit-generating instrument</li>
              <li>promise profits, returns, or price appreciation</li>
              <li>imply endorsement or approval by TokenFi, Minidev, or Clanker</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.4 Legal & Regulatory Compliance</h3>
            <p className="mb-2">You are solely responsible for compliance with:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>securities laws</li>
              <li>commodities laws</li>
              <li>consumer protection laws</li>
              <li>advertising and disclosure laws</li>
              <li>tax obligations</li>
            </ul>
            <p className="mt-2 text-gray-600">in all applicable jurisdictions.</p>
          </section>

          {/* Section 4 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">4. NO SECURITIES OR FINANCIAL PROMISES</h2>
            <p className="mb-4">You acknowledge and agree that:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>TokenFi makes no determination as to whether your Token is a security</li>
              <li>Token classification depends on your conduct, marketing, and usage</li>
              <li>You assume all regulatory and legal risk arising from the Token</li>
            </ul>
            <p className="mb-2">TokenFi expressly disclaims any responsibility for:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>securities compliance</li>
              <li>whitepapers or disclosures</li>
              <li>regulatory filings or approvals</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">5. TRADING, FEES & REVENUE SPLITS</h2>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.1 Third-Party Trading</h3>
            <p className="mb-4">You acknowledge that:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>Token trading occurs via third-party decentralized protocols, including Uniswap (v4 pools)</li>
              <li>TokenFi does not control liquidity, pricing, execution, or market behavior</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.2 Protocol-Level Fees</h3>
            <p className="mb-4">Certain trades may generate protocol-enforced fees (e.g., 1% Uniswap v4 pool fee).</p>
            <p className="mb-2">You acknowledge and agree that:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>fee logic is implemented at the protocol level</li>
              <li>fees may be automatically split between Clanker, Minidev, and you (as Creator)</li>
              <li>TokenFi does not guarantee fee amounts, frequency, or continuity</li>
              <li>Protocol upgrades or governance decisions may alter fee mechanics without notice</li>
            </ul>
          </section>

          {/* Section 6 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">6. IRREVERSIBILITY & PUBLICATION</h2>
            <p className="mb-4">You acknowledge that:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>Token creation and deployment may be irreversible</li>
              <li>Blockchain transactions cannot be undone</li>
              <li>Tokens may remain tradable even if you abandon the project</li>
              <li>TokenFi bears no responsibility for post-deployment outcomes</li>
            </ul>
          </section>

          {/* Section 7 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">7. DISCLAIMER OF RESPONSIBILITY</h2>
            <p className="mb-4">To the maximum extent permitted by law:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>TokenFi does not verify creator identity, claims, or legitimacy</li>
              <li>TokenFi does not audit or validate Tokens</li>
              <li>TokenFi is not responsible for:
                <ul className="list-disc list-inside ml-6 mt-2 space-y-1">
                  <li>creator misconduct</li>
                  <li>abandoned projects</li>
                  <li>token price collapse</li>
                  <li>losses suffered by token holders</li>
                  <li>third-party protocol failures</li>
                </ul>
              </li>
            </ul>
          </section>

          {/* Section 8 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">8. INDEMNIFICATION (CRITICAL)</h2>
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-4">
              <p className="text-red-800 font-medium">You agree to indemnify, defend, and hold harmless:</p>
            </div>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>TokenFi Inc.</li>
              <li>tokens.fun</li>
              <li>Minidev</li>
              <li>Clanker</li>
              <li>all affiliates, officers, directors, employees, contractors, and agents</li>
            </ul>
            <p className="mb-2">from and against any and all claims, damages, losses, liabilities, costs, and expenses (including reasonable attorneys&apos; fees) arising out of or relating to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>the Token you create</li>
              <li>statements, promises, or representations you make</li>
              <li>marketing or promotion of the Token</li>
              <li>regulatory or enforcement actions</li>
              <li>intellectual property claims</li>
              <li>losses suffered by token holders or third parties</li>
            </ul>
          </section>

          {/* Section 9 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">9. PLATFORM ENFORCEMENT</h2>
            <p className="mb-4">TokenFi reserves the right, in its sole discretion, to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>restrict access to the interface</li>
              <li>hide or delist Tokens from the UI</li>
              <li>block Creator accounts</li>
            </ul>
            <p className="mb-2">where necessary to:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li>comply with law</li>
              <li>mitigate legal or reputational risk</li>
              <li>respond to credible complaints</li>
            </ul>
            <p className="text-gray-600 italic">Because the platform is non-custodial, TokenFi cannot seize Tokens or funds.</p>
          </section>

          {/* Section 10 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">10. GOVERNING LAW & ARBITRATION</h2>
            <p className="mb-4">This Agreement is governed by the laws of India.</p>
            <p className="mb-4">Any dispute arising out of or relating to this Agreement shall be resolved exclusively by final and binding arbitration:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700 mb-4">
              <li><strong>Institution:</strong> Gujarat Chamber of Commerce & Industries (GCCI)</li>
              <li><strong>Seat / Legal Place:</strong> Ahmedabad, India</li>
              <li><strong>Language:</strong> English</li>
              <li><strong>Arbitrator:</strong> Sole arbitrator appointed under GCCI bye-laws</li>
            </ul>
            <p className="text-gray-600 italic">This clause survives termination.</p>
          </section>

          {/* Section 11 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">11. SURVIVAL</h2>
            <p className="mb-4">The following sections survive termination:</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>Representations & Warranties</li>
              <li>Indemnification</li>
              <li>Disclaimers</li>
              <li>Governing Law & Arbitration</li>
            </ul>
          </section>

          {/* Section 12 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">12. ACKNOWLEDGEMENT & ACCEPTANCE</h2>
            <div className="bg-gray-100 rounded-2xl p-6">
              <p className="mb-4">By creating or publishing a Token, you acknowledge and agree that:</p>
              <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
                <li>you are solely responsible for the Token</li>
                <li>TokenFi acts only as neutral software infrastructure</li>
                <li>you assume all legal, financial, and regulatory risk</li>
              </ul>
              <p className="font-semibold text-red-600">If you do not agree, do not create a Token.</p>
            </div>
          </section>
        </div>
      </main>
      
      <Footer />
    </div>
  );
}
