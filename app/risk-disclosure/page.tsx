"use client";

import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";

export default function RiskDisclosurePage() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Navbar />
      
      <main className="max-w-4xl mx-auto px-4 py-12">
        <h1 className="text-4xl font-bold mb-2">Risk Disclosure</h1>
        <p className="text-gray-500 mb-8">Last Updated: December 26, 2025</p>
        
        <div className="prose prose-gray max-w-none">
          <div className="bg-red-50 border border-red-200 rounded-2xl p-6 mb-8">
            <p className="text-red-800 font-semibold text-lg mb-2">⚠️ Important Warning</p>
            <p className="text-red-700">
              Digital assets and cryptocurrency tokens are highly speculative and involve significant risk. You should only participate with funds you can afford to lose entirely. Please read this entire disclosure carefully before using tokens.fun.
            </p>
          </div>

          {/* Section 1 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">1. GENERAL RISK WARNING</h2>
            <p className="mb-4">By using tokens.fun, you acknowledge and accept the following risks:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li><strong>Total Loss Risk:</strong> You may lose 100% of your investment. Token values can go to zero.</li>
              <li><strong>No Guarantees:</strong> Past performance does not indicate future results. There are no guaranteed returns.</li>
              <li><strong>Volatility:</strong> Cryptocurrency markets are extremely volatile. Prices can change dramatically within minutes.</li>
              <li><strong>Liquidity Risk:</strong> You may not be able to sell tokens when you want or at the price you expect.</li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">2. TOKEN-SPECIFIC RISKS</h2>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.1 Newly Created Tokens</h3>
            <p className="mb-4">Tokens created on tokens.fun are new, unproven digital assets. Specific risks include:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>No established track record or history</li>
              <li>Unknown or anonymous creators</li>
              <li>No underlying assets, revenue, or business operations</li>
              <li>Potential for manipulation, fraud, or abandonment</li>
              <li>Limited or no utility beyond speculation</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.2 Smart Contract Risks</h3>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>Smart contracts may contain bugs, vulnerabilities, or exploits</li>
              <li>Code audits do not guarantee security</li>
              <li>Interactions with multiple protocols increase complexity and risk</li>
              <li>Upgrades or changes to underlying protocols may affect token functionality</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">2.3 Market Manipulation</h3>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>Low liquidity tokens are susceptible to price manipulation</li>
              <li>&quot;Pump and dump&quot; schemes are common in cryptocurrency markets</li>
              <li>Large holders (&quot;whales&quot;) can significantly impact prices</li>
              <li>Wash trading and fake volume may create false impressions of activity</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">3. PLATFORM RISKS</h2>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.1 Non-Custodial Nature</h3>
            <p className="mb-4">tokens.fun is a non-custodial platform. This means:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>You are solely responsible for your wallet security</li>
              <li>Lost private keys or seed phrases cannot be recovered</li>
              <li>We cannot reverse transactions or recover stolen funds</li>
              <li>You bear full responsibility for transaction accuracy</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.2 Third-Party Dependencies</h3>
            <p className="mb-4">The platform relies on third-party services including:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>Blockchain networks (Base, Ethereum)</li>
              <li>Decentralized exchanges (Uniswap)</li>
              <li>Wallet providers</li>
              <li>RPC providers and infrastructure</li>
            </ul>
            <p className="text-gray-600">Failures or issues with these services may affect your ability to use the platform or access your tokens.</p>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">3.3 Interface Limitations</h3>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>The interface may experience downtime, errors, or delays</li>
              <li>Price quotes and estimates may be inaccurate</li>
              <li>Slippage may result in receiving less than expected</li>
              <li>Failed transactions may still incur gas fees</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">4. REGULATORY RISKS</h2>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li><strong>Legal Uncertainty:</strong> Cryptocurrency regulations vary by jurisdiction and are evolving rapidly</li>
              <li><strong>Securities Laws:</strong> Some tokens may be classified as securities, subjecting them to additional regulations</li>
              <li><strong>Tax Obligations:</strong> You are responsible for understanding and complying with tax laws in your jurisdiction</li>
              <li><strong>Access Restrictions:</strong> Regulatory changes may restrict access to the platform or specific tokens</li>
              <li><strong>Enforcement Actions:</strong> Government actions against token creators or platforms may affect token value or accessibility</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">5. TECHNICAL RISKS</h2>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.1 Blockchain Risks</h3>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>Network congestion may cause delays or failed transactions</li>
              <li>Gas fees can be unpredictable and expensive</li>
              <li>Blockchain reorganizations may affect transaction finality</li>
              <li>Protocol upgrades may introduce unexpected changes</li>
            </ul>
            
            <h3 className="text-lg font-semibold mt-6 mb-3">5.2 Wallet Security</h3>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>Phishing attacks targeting wallet credentials</li>
              <li>Malicious smart contract approvals</li>
              <li>Compromised devices or browsers</li>
              <li>Social engineering attacks</li>
            </ul>
          </section>

          {/* Section 6 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">6. FINANCIAL RISKS</h2>
            <div className="bg-yellow-50 border border-yellow-200 rounded-2xl p-4 mb-4">
              <p className="text-yellow-800 font-medium">Important Financial Considerations:</p>
            </div>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li><strong>Not Investment Advice:</strong> Nothing on this platform constitutes financial, investment, legal, or tax advice</li>
              <li><strong>Do Your Own Research:</strong> You are responsible for evaluating any token before purchasing</li>
              <li><strong>No Fiduciary Duty:</strong> TokenFi has no fiduciary relationship with users</li>
              <li><strong>Impermanent Loss:</strong> Providing liquidity may result in losses compared to simply holding tokens</li>
              <li><strong>Fee Impact:</strong> Trading fees, gas costs, and slippage reduce returns</li>
            </ul>
          </section>

          {/* Section 7 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">7. CREATOR-SPECIFIC RISKS</h2>
            <p className="mb-4">If you create a token on tokens.fun, additional risks include:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700">
              <li>Personal liability for misrepresentations or fraud</li>
              <li>Regulatory scrutiny and potential enforcement actions</li>
              <li>Reputational damage if the token fails or is perceived negatively</li>
              <li>Inability to control secondary market activity</li>
              <li>Potential classification of your token as a security</li>
            </ul>
          </section>

          {/* Section 8 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">8. LIMITATION OF LIABILITY</h2>
            <div className="bg-gray-100 rounded-2xl p-6">
              <p className="mb-4">To the maximum extent permitted by law:</p>
              <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
                <li>TokenFi is not liable for any losses arising from your use of the platform</li>
                <li>TokenFi does not guarantee the accuracy of any information displayed</li>
                <li>TokenFi is not responsible for the actions of token creators or other users</li>
                <li>Your use of the platform is entirely at your own risk</li>
              </ul>
              <p className="text-gray-600 italic">See our Terms & Conditions for complete liability limitations.</p>
            </div>
          </section>

          {/* Section 9 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">9. ACKNOWLEDGEMENT</h2>
            <div className="bg-red-50 border border-red-300 rounded-2xl p-6">
              <p className="text-red-800 font-semibold mb-4">By using tokens.fun, you acknowledge that:</p>
              <ul className="list-disc list-inside space-y-2 text-red-700">
                <li>You have read and understood this Risk Disclosure</li>
                <li>You understand the risks involved in cryptocurrency trading and token creation</li>
                <li>You are solely responsible for your decisions and any resulting losses</li>
                <li>You have the financial capacity to bear potential losses</li>
                <li>You will not hold TokenFi liable for any losses</li>
              </ul>
            </div>
          </section>

          {/* Section 10 */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">10. SEEK PROFESSIONAL ADVICE</h2>
            <p className="mb-4">Before engaging with cryptocurrency tokens, we strongly recommend consulting:</p>
            <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
              <li>A licensed financial advisor</li>
              <li>A tax professional familiar with cryptocurrency</li>
              <li>A legal professional in your jurisdiction</li>
            </ul>
            <p className="text-gray-600">Professional advice can help you understand the specific risks and obligations relevant to your situation.</p>
          </section>

          {/* Contact */}
          <section className="mb-8">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">Questions?</h2>
            <div className="bg-gray-100 rounded-2xl p-6">
              <p className="mb-2">If you have questions about this Risk Disclosure, contact us at:</p>
              <p><a href="mailto:j@earnkit.com" className="text-primary font-medium hover:underline">j@earnkit.com</a></p>
            </div>
          </section>
        </div>
      </main>
      
      <Footer />
    </div>
  );
}
