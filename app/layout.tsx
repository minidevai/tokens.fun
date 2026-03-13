import type { Metadata } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import "./globals.css";
import { ReactNode } from "react";
import { Providers } from "./providers/providers";
import { ModalProvider } from "./providers/ModalProvider";
import localFont from "next/font/local";

const funnelDisplay = Funnel_Display({
  variable: "--font-funnel-display",
  subsets: ["latin"],
});

const funnelSans = Funnel_Sans({
  variable: "--font-funnel-sans",
  subsets: ["latin"],
});

const awesomeSerif = localFont({
  src: "../public/fonts/Awesome-serif-VAR-VF.ttf",
  variable: "--font-awesome-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    template: "%s | tokens.fun",
    default: "tokens.fun | Believe in Builders",
  },
  description:
    "Trade tokens of AI-powered apps and agents. Back the builders shaping crypto's future on Base.",
  keywords: [
    // Core Appcoin / Product
    "appcoin launchpad",
    "app token launchpad",
    "appcoin platform",
    "launch app token",
    "web3 app tokens",
    "appcoin trading",
    "appcoin marketplace",
    "app based tokens",
    "tokenized apps",
    "tokenized ai apps",

    // Clanker Alternative / Comparisons
    "clanker alternative",
    "alternative to clanker",
    "clanker appcoin",
    "clanker launchpad",
    "clanker competitor",
    "appcoin launchpad like clanker",

    // Trading / ETH
    "trade app tokens",
    "trade appcoins",
    "trade tokens with eth",
    "eth token trading platform",
    "buy app tokens with eth",
    "sell app tokens",
    "onchain token trading",
    "dex for app tokens",
    "base chain token trading",

    // Web3 / Blockchain
    "web3 launchpad",
    "blockchain launchpad",
    "token launchpad",
    "dapp launchpad",
    "smart contract launchpad",
    "onchain launchpad",
    "base chain launchpad",
    "ethereum based tokens",
    "evm token platform",

    // App Tokens / Monetization
    "app utility token",
    "tokenized app economy",
    "in-app crypto token",
    "app reward token",
    "tokenized app monetization",
    "creator tokens",
    "builder tokens",
    "app revenue tokens",
    "usage based crypto tokens",

    // AI Apps / Agents
    "ai app tokens",
    "ai agent tokens",
    "tokens for ai apps",
    "tokenized ai agents",
    "ai powered app economy",
    "ai startup tokens",

    // Founders / Builders
    "launch token without coding",
    "no code token launchpad",
    "web3 tools for founders",
    "token creation platform",
    "launch crypto token easily",
    "founder token platform",
    "startup token launchpad",
    "indie hacker crypto tools",

    // Investors / Discovery
    "discover new app tokens",
    "early stage crypto apps",
    "invest in appcoins",
    "appcoin investing",
    "onchain startup investing",
    "crypto for builders",

    // Geography
    "best appcoin launchpad usa",
    "best appcoin launchpad india",
    "crypto launchpad usa",
    "crypto launchpad india",
    "web3 platform usa",
    "web3 platform india",

    // Brand / Context (existing + expanded)
    "tokens.fun",
    "tokens fun",
    "Tokens.fun",
    "Minidev",
    "Minidevai",
    "Minidev tokens",
    "Tokens by Minidev",

    // Generic / Support
    "token",
    "crypto tokens",
    "web3 tokens",
    "onchain economy",
    "crypto builders platform",
  ],

  openGraph: {
    title: "tokens.fun | Believe in Builders",
    siteName: "Tokens",
    url: "https://tokens.fun",
    type: "website",
    locale: "en_US",
    description:
      "Trade tokens of AI-powered apps and agents. Back the builders shaping crypto's future on Base.",
    images: [
      {
        url: "https://tokens.fun/og-image.png",
        width: 1200,
        height: 630,
        alt: "Tokens.fun Platform Preview",
      },
    ],
  },
  twitter: {
    site: "@tokensdotfun",
    creator: "@tokensdotfun",
    card: "summary_large_image",
    title: "tokens.fun | Believe in Builders",
    description:
      "Trade tokens of AI-powered apps and agents. Back the builders shaping crypto's future on Base.",
    images: [
      {
        url: "https://tokens.fun/og-image.png",
        alt: "Tokens.fun Platform Preview",
      },
    ],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="apple-mobile-web-app-title" content="Tokens.fun" />
      </head>
      <body
        className={`${funnelDisplay.variable} ${funnelSans.variable} ${awesomeSerif.variable} font-title antialiased selection:text-bg selection:bg-text`}
      >
        <Providers>
          <ModalProvider>{children}</ModalProvider>
        </Providers>
      </body>
    </html>
  );
}
