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
            className="text-subtle-foreground text-xl hover:text-foreground transition-colors"
          >
            <FaXTwitter />
          </a>

          <a
            href="https://community.tokens.fun"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Discord community"
            className="text-subtle-foreground text-xl hover:text-foreground transition-colors"
          >
            <FaDiscord />
          </a>

          <a
            href="https://warpcast.com/tokensfun"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Farcaster profile"
            className="text-subtle-foreground text-xl hover:text-foreground transition-colors"
          >
            <SiFarcaster />
          </a>
        </div>
        <div className="flex items-center gap-6 text-sm text-subtle-foreground">
          <Link
            href="/terms"
            className="hover:text-foreground transition-colors"
          >
            Terms
          </Link>
          <Link
            href="/privacy"
            className="hover:text-foreground transition-colors"
          >
            Privacy
          </Link>
          <Link
            href="/risk-disclosure"
            className="hover:text-foreground transition-colors"
          >
            Risk Disclosure
          </Link>
        </div>
        <div className="flex items-center gap-6 text-sm text-subtle-foreground">
          <Link
            href="/token-creator-agreement"
            className="hover:text-foreground transition-colors"
          >
            Token Creator Agreement
          </Link>
          {/* <Link
            href="/ai-agent-terms"
            className="hover:text-foreground transition-colors"
          >
            AI Agent Terms
          </Link> */}
        </div>
      </div>
      <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col md:flex-row items-center justify-center gap-6">
        <div className="flex items-center gap-6 text-sm text-subtle-foreground">
          Powered by Clanker
        </div>
        <div className="flex items-center text-center text-sm text-subtle-foreground">
          &copy; {new Date().getFullYear()} TokenFi Inc. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
