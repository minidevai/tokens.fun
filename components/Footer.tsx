import Link from "next/link";
import { FaDiscord } from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { SiFarcaster } from "react-icons/si";

export default function Footer() {
  return (
    <footer className="w-full my-10">
      <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col md:flex-row items-center justify-center gap-6">
        <div className="flex items-center gap-6">
          <a
            href="https://x.com/tokensdotfun"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="X profile"
            className="text-gray-600 text-xl hover:text-gray-900 transition-colors"
          >
            <FaXTwitter />
          </a>

          <a
            href="https://community.tokens.fun"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Discord community"
            className="text-gray-600 text-xl hover:text-gray-900 transition-colors"
          >
            <FaDiscord />
          </a>

          <a
            href="https://warpcast.com/tokensfun"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Farcaster profile"
            className="text-gray-600 text-xl hover:text-gray-900 transition-colors"
          >
            <SiFarcaster />
          </a>
        </div>
        <div className="flex items-center gap-6 text-sm text-gray-600">
          <Link href="/terms" className="hover:text-gray-900 transition-colors">
            Terms
          </Link>
          <Link
            href="/privacy"
            className="hover:text-gray-900 transition-colors"
          >
            Privacy
          </Link>
          <Link
            href="/risk-disclosure"
            className="hover:text-gray-900 transition-colors"
          >
            Risk Disclosure
          </Link>
        </div>
        <div className="flex items-center gap-6 text-sm text-gray-600">
          <Link
            href="/token-creator-agreement"
            className="hover:text-gray-900 transition-colors"
          >
            Token Creator Agreement
          </Link>
          {/* <Link
            href="/ai-agent-terms"
            className="hover:text-gray-900 transition-colors"
          >
            AI Agent Terms
          </Link> */}
        </div>
      </div>
      <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col md:flex-row items-center justify-center gap-6">
        <div className="flex items-center gap-6 text-sm text-gray-600">
          Powered by Doppler
        </div>
        <div className="flex items-center text-center text-sm text-gray-600">
          &copy; {new Date().getFullYear()} TokenFi Inc. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
