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
  title: "Tokens | The AppCoin Launchpad",
  description:
    "Tokens.fun is an AppCoin launchpad to create, launch, and manage app tokens. Tokenize apps, build in-app economies, and reward users with crypto.",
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
    "Minidev",
    "Clanker alternative",

    // Others
    "Token",
    "Clanker",
    "Minidev",
  ],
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
