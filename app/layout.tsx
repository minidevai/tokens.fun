import type { Metadata } from "next";
import {
  Funnel_Display,
  Inter,
  Instrument_Serif,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";
import "./globals.css";
import { ReactNode } from "react";
import { Providers } from "./providers/providers";
import { ModalProvider } from "./providers/ModalProvider";
import localFont from "next/font/local";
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

const inter = Inter({
  variable: "--font-inter",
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

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const awesomeSerif = localFont({
  src: "../public/fonts/Awesome-serif-VAR-VF.ttf",
  variable: "--font-awesome-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    template: "%s",
    default: "Tokens | Launch Your Onchain Startup",
  },
  description:
    "Bring an idea. We build the app, launch the token, and your community backs you from day one. Free to launch, live in minutes.",
  keywords: [
    // Primary Keywords from Image
    "onchain startup",
    "token launchpad",
    "launch a token",
    "launch an appcoin",
    "app token launch",
    "crypto launchpad",

    // Secondary Keywords
    "launch token free",
    "build app with token",
    "token with revenue",
    "onchain app builder",
    "Web3 app builder",
    "crypto app builder",
    "crypto startup platform",
    "token buyback mechanism",
    "appcoin",

    // Long-tail & Search Intent
    "how to launch a token with an app",
    "launch onchain startup for free",
    "token launchpad that builds the app",
    "no code crypto startup launch",
    "token with real product behind it",
    "validate startup idea with token",

    // Categorical / Tech
    "appcoin launchpad",
    "clanker alternative",
    "base chain token trading",
    "ai agent tokens",
    "tokenized ai apps",
    "startup token launchpad",
    "tokens.fun",
  ],

  openGraph: {
    title: "Tokens | Launch Your Onchain Startup",
    siteName: "Tokens",
    url: "https://tokens.fun",
    type: "website",
    locale: "en_US",
    description:
      "Bring an idea. We build the app, launch the token, and your community backs you from day one. Free to launch, live in minutes.",
    images: [
      {
        url: "https://tokens.fun/og-image.webp",
        width: 1200,
        height: 630,
        alt: "Tokens | Launch Your Onchain Startup",
      },
    ],
  },
  other: {
    "base:app_id": "69c23613c28019cfbb9e8e66",
  },
  twitter: {
    site: "@tokensdotfun",
    creator: "@tokensdotfun",
    card: "summary_large_image",
    title: "Tokens | Launch Your Onchain Startup",
    description:
      "Bring an idea. We build the app, launch the token, and your community backs you from day one.",
    images: [
      {
        url: "https://tokens.fun/og-image.webp",
        alt: "Tokens | Launch Your Onchain Startup",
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
        className={`${funnelDisplay.variable} ${spaceGrotesk.variable}  ${jetBrains.variable} ${awesomeSerif.variable} ${instrumentSerif.variable} ${inter.variable} font-title antialiased selection:text-bg selection:bg-text`}
      >
        <Providers>
          <ModalProvider>{children}</ModalProvider>
        </Providers>
      </body>
    </html>
  );
}
