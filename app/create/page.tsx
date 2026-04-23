import NavBar from "@/components/NavBar";
import CreateSection from "@/components/CreateSection";
import Footer from "@/components/Footer";
import LaunchPasswordGate from "@/components/LaunchPasswordGate";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tokens | Launch Your Onchain Startup",
  description:
    "Create and launch your app token on Base in minutes. No coding required—just deploy, lock, and go.",
  openGraph: {
    title: "Tokens | Launch Your Onchain Startup",
    description: `Create and launch your app token on Base in minutes. No coding required—just deploy, lock, and go.`,
    images: ["https://tokens.fun/og-image.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Tokens | Launch Your Onchain Startup",
    images: ["https://tokens.fun/og-image.png"],
  },
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; mode?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="">
      <NavBar authMode="context" />
      <main className="mb-32">
        <LaunchPasswordGate>
          <CreateSection referralCode={params.ref} mode={params.mode} />
        </LaunchPasswordGate>
      </main>
      <Footer />
    </div>
  );
}
