import type { Metadata } from "next";
import {
  Funnel_Display,
  Instrument_Serif,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";
import { ReactNode } from "react";
import { Providers } from "./providers/providers";
import Script from "next/script";

const funnelDisplay = Funnel_Display({
  variable: "--font-funnel-display",
  subsets: ["latin"],
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const jetBrains = JetBrains_Mono({
  variable: "--font-jetBrains-mono",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun",
  ),
  title: {
    template: "%s",
    default: "Tokens | Launch Autonomous Agents That Earn",
  },
  description:
    "Tokenize your AI agent. It builds apps, earns onchain, and buys back your token, automatically. Free to launch, live in minutes.",
  keywords: [
    // Primary Keywords — agent coins, earning, buybacks
    "agent coins",
    "autonomous AI agent",
    "AI agents that earn",
    "tokenize AI agent",
    "agent that earns onchain",
    "token buyback",

    // Secondary Keywords
    "launch token free",
    "AI agent builds apps",
    "token with revenue",
    "onchain AI agent",
    "agent token buyback",
    "revenue-backed token",
    "crypto AI agent platform",
    "token buyback mechanism",
    "agent coin launchpad",

    // Long-tail & Search Intent
    "how to launch an AI agent that earns",
    "launch an autonomous agent for free",
    "AI agent that buys back your token",
    "no code AI agent launch",
    "token backed by agent revenue",
    "earn onchain with an AI agent",

    // Categorical / Tech
    "agent coin",
    "clanker alternative",
    "base chain token trading",
    "ai agent tokens",
    "tokenized ai agents",
    "autonomous agent launchpad",
    "tokens.fun",
  ],

  openGraph: {
    title: "Tokens | Launch Autonomous Agents That Earn",
    siteName: "Tokens",
    url: "https://tokens.fun",
    type: "website",
    locale: "en_US",
    description:
      "Tokenize your AI agent. It builds apps, earns onchain, and buys back your token, automatically. Free to launch, live in minutes.",
    images: [
      {
        url: "https://tokens.fun/og-image.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Tokens | Launch Autonomous Agents That Earn",
      },
    ],
  },
  other: {
    "base:app_id": "6a79acadd198f685bc61e2e7",
  },
  twitter: {
    site: "@tokensdotfun",
    creator: "@tokensdotfun",
    card: "summary_large_image",
    title: "Tokens | Launch Autonomous Agents That Earn",
    description:
      "Tokenize your AI agent. It builds apps, earns onchain, and buys back your token, automatically.",
    images: [
      {
        url: "https://tokens.fun/og-image.png",
        alt: "Tokens | Launch Autonomous Agents That Earn",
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
      <Script
        src="https://www.googletagmanager.com/gtag/js?id=G-82B1MX4KS6"
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', 'G-82B1MX4KS6');
        `}
      </Script>
      <body
        className={`${funnelDisplay.variable} ${jetBrains.variable} ${instrumentSerif.variable} font-funnel-display antialiased selection:text-background selection:bg-foreground`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
