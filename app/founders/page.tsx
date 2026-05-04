import NavBar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";
import { Metadata } from "next";
import FoundersSection from "@/components/founders/FoundersSection";

export const metadata: Metadata = {
  title: "Token Founders | Get Your App Built Free and Launch on Demo Day",
  description:
    "Apply to Token Founders. Bring an Idea, we build the entire product — frontend, backend, smart contracts — and launch together on Demo Day. 4 weeks. Free.",
  openGraph: {
    title: "Token Founders | Get Your App Built Free and Launch on Demo Day",
    description:
      "Apply to Token Founders. Bring an Idea, we build the entire product — frontend, backend, smart contracts — and launch together on Demo Day. 4 weeks. Free.",
    images: ["https://tokens.fun/og-image.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Token Founders | Get Your App Built Free and Launch on Demo Day",
    images: ["https://tokens.fun/og-image.png"],
  },
};

export default async function Founders() {
  return (
    <div className="">
      <NavBar />
      <main className="mb-32">
        <FoundersSection />
      </main>
      <Footer />
    </div>
  );
}
