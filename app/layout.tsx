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
    default: "Tokens | Tokenize Everything",
  },
  description:
    "Tokenize everything. Describe it, pick a market, and launch a token in minutes — free. Instant liquidity on Base, powered by Clanker.",
  keywords: [
    // Primary — tokenize everything
    "tokenize everything",
    "tokenize anything",
    "launch a token",
    "launch token free",
    "token launchpad",
    "create a token",
    "meme coin launchpad",

    // Secondary — how / what
    "how to launch a token",
    "launch a token for free",
    "instant liquidity token",
    "no code token launch",
    "base chain token",
    "base chain token trading",

    // Categorical / Tech
    "clanker alternative",
    "uniswap v4 launch",
    "onchain token launch",
    "crypto launchpad",
    "tokens.fun",
  ],

  openGraph: {
    title: "Tokens | Tokenize Everything",
    siteName: "Tokens",
    url: "https://tokens.fun",
    type: "website",
    locale: "en_US",
    description:
      "Tokenize everything. Describe it, pick a market, and launch a token in minutes — free. Instant liquidity on Base.",
    images: [
      {
        url: "https://tokens.fun/og-image.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Tokens | Tokenize Everything",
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
    title: "Tokens | Tokenize Everything",
    description:
      "Tokenize everything. Describe it, pick a market, and launch a token in minutes — free.",
    images: [
      {
        url: "https://tokens.fun/og-image.png",
        alt: "Tokens | Tokenize Everything",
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
