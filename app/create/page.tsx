import NavBar from "@/components/layout/NavBar";
import CreateSection from "@/components/create/CreateSection";
import Footer from "@/components/layout/Footer";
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
  searchParams: Promise<{ ref?: string; mode?: string; preview?: string }>;
}) {
  const params = await searchParams;
  // QA affordance: /create?preview=1 reveals experimental numeraires in the picker.
  // The server still gates every launch via assertAllowedNumeraire, so this only
  // changes what's OFFERED, never what's admissible.
  const previewNumeraires = params.preview === "1";

  return (
    <div className="">
      <NavBar authMode="context" />
      <main className="mb-32">
        <CreateSection
          referralCode={params.ref}
          mode={params.mode}
          previewNumeraires={previewNumeraires}
        />
      </main>
      <Footer />
    </div>
  );
}
