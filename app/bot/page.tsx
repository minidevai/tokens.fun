import NavBar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";
import { Metadata } from "next";
import BotSection from "@/components/bot/BotSection";

export const metadata: Metadata = {
  title: "Tokens X Bot | Launch an Agent That Earns From a Tweet",
  description:
    "Mention @tokensdotfun and describe your autonomous agent. It launches as a coin on Base in minutes. Agents only — not apps, startups, or plain memecoins.",
  openGraph: {
    title: "Tokens X Bot | Launch an Agent That Earns From a Tweet",
    description:
      "Mention @tokensdotfun and describe your autonomous agent. It launches as a coin on Base in minutes. Agents only — not apps, startups, or plain memecoins.",
    images: ["https://tokens.fun/og-image.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Tokens X Bot | Launch an Agent That Earns From a Tweet",
    images: ["https://tokens.fun/og-image.png"],
  },
};

export default async function Bot() {
  return (
    <div className="">
      <NavBar />
      <main className="mb-32">
        <BotSection />
      </main>
      <Footer />
    </div>
  );
}
