import type { Metadata } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import "./globals.css";
import { ReactNode } from "react";
import { Providers } from "./providers/providers";
import { ModalProvider } from "./providers/ModalProvider";

const funnelDisplay = Funnel_Display({
  variable: "--font-funnel-display",
  subsets: ["latin"],
});

const funnelSans = Funnel_Sans({
  variable: "--font-funnel-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "tokens.fun | Believe in Builders",
  description:
    "Trade tokens of AI-powered apps and agents. Back the builders shaping crypto's future on Base.",
  keywords: [
    // Core
    "appcoin launchpad",
    "app token launchpad",
    "appcoin platform",
    "launch app token",
    "web3 app tokens",

    // Web3 / Blockchain
    "web3 launchpad",
    "blockchain launchpad",
    "token launchpad",
    "dapp launchpad",
    "smart contract launchpad",

    // App Tokens / Monetization
    "app utility token",
    "tokenized app economy",
    "in-app crypto token",
    "app reward token",
    "tokenized app monetization",

    // Founders / No-Code
    "no code token launchpad",
    "launch token without coding",
    "web3 tools for founders",
    "token creation platform",

    // Brand / Context
    "Tokens.fun",
    "Minidevai",
    "Clanker alternative",

    // Others
    "Token",
    "Clanker",
    "Minidev",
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
        className={`${funnelDisplay.variable} ${funnelSans.variable} font-title antialiased selection:text-bg selection:bg-text`}
      >
        <Providers>
          <ModalProvider>{children}</ModalProvider>
        </Providers>
      </body>
    </html>
  );
}
