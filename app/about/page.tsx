import NavBar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";
import { Metadata } from "next";
import AboutSection from "@/components/about/AboutSection";

export const metadata: Metadata = {
  title: "About Tokens | Building the Infrastructure for Onchain Startups",
  description:
    "Tokens connects apps to tokens so neither dies alone. Learn why we built it, who's behind it, and where we're taking it.",
  openGraph: {
    title: "About Tokens | Building the Infrastructure for Onchain Startups",
    description: `Tokens connects apps to tokens so neither dies alone. Learn why we built it, who's behind it, and where we're taking it.`,
    images: ["https://tokens.fun/og-image.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "About Tokens | Building the Infrastructure for Onchain Startups",
    images: ["https://tokens.fun/og-image.png"],
  },
};

export default async function About() {
  return (
    <div className="">
      <NavBar />
      <main className="mb-32">
        <AboutSection />
      </main>
      <Footer />
    </div>
  );
}
