import Link from "next/link";
import { FaXTwitter } from "react-icons/fa6";
import { SiFarcaster } from "react-icons/si";

export default function Footer() {
  return (
    <footer className="w-full mt-10 mb-5">
      <div className="max-w-6xl mx-auto px-4 py-8 flex flex-col md:flex-row items-center justify-center gap-6">
        <div className="flex items-center gap-6 text-sm text-gray-600">
          <span>Powered by Clanker</span>
          <Link href="/terms" className="hover:text-gray-900 transition-colors">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-gray-900 transition-colors">
            Privacy
          </Link>
          <Link href="/risk-disclosure" className="hover:text-gray-900 transition-colors">
            Risk Disclosure
          </Link>
          <a 
            href="https://docs.clanker.world" 
            target="_blank" 
            rel="noopener noreferrer"
            className="hover:text-gray-900 transition-colors"
          >
            Docs
          </a>
        </div>
        <div className="flex items-center gap-6">
          <a 
            href="https://x.com/tokensfun" 
            target="_blank"
            rel="noopener noreferrer"
            aria-label="X profile" 
            className="text-gray-600 text-xl hover:text-gray-900 transition-colors"
          >
            <FaXTwitter />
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
      </div>
    </footer>
  );
}
