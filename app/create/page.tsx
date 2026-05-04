import NavBar from "@/components/layout/NavBar";
import CreateSection from "@/components/create/CreateSection";
import Footer from "@/components/layout/Footer";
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

  // The password gate only covers the new-token Launch flow. /create?mode=import
  // is the "add my existing app" entry point — attaching an app to an existing
  // tokens.fun coin or importing an external Base token. That path is already
  // gated by the on-chain deployer check in /api/v1/tokens/import, so the
  // password prompt is redundant and just adds friction.
  const isAddAppFlow = params.mode === "import";
  const content = (
    <CreateSection referralCode={params.ref} mode={params.mode} />
  );

  return (
    <div className="">
      <NavBar authMode="context" />
      <main className="mb-32">
        {isAddAppFlow ? (
          content
        ) : (
          <LaunchPasswordGate>{content}</LaunchPasswordGate>
        )}
      </main>
      <Footer />
    </div>
  );
}
