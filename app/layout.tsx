import type { Metadata } from "next";
import localFont from "next/font/local";
import { ReactNode } from "react";
import "./globals.css";

const kaftan = localFont({
  src: "./fonts/kaftan-serif.woff2",
  weight: "400",
  variable: "--font-kaftan",
  display: "swap",
});

const funnel = localFont({
  src: "./fonts/funnel-sans-latin-wght-normal.woff2",
  weight: "300 800",
  variable: "--font-funnel",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun"),
  title: "tokens.fun",
  description: "Believe in builders.",
  openGraph: {
    title: "tokens.fun",
    description: "Believe in builders.",
    siteName: "tokens.fun",
    url: "https://tokens.fun",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "tokens.fun",
    description: "Believe in builders.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`${kaftan.variable} ${funnel.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
