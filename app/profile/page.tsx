import NavBar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";
import { Metadata } from "next";
import ProfileSection from "@/components/profile/ProfileSection";
import { getOurTokens } from "../lib/api";
import { mapCardDataListToTokenCards } from "../lib/mappers/profileMappers";

export const metadata: Metadata = {
  title: "Profile | Tokens",
  description: "View profile on Tokens",
  openGraph: {
    title: "Profile | Tokens",
    description: `View profile on Tokens`,
    images: ["https://tokens.fun/og-image.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Profile | Tokens",
    images: ["https://tokens.fun/og-image.png"],
  },
};

export default async function Home() {
  const cards = await getOurTokens(20, undefined);
  const tokenCardDataArray = mapCardDataListToTokenCards(cards);

  return (
    <div className="">
      <NavBar />
      <main className="mb-32">
        <ProfileSection tokens={tokenCardDataArray} />
      </main>
      <Footer />
    </div>
  );
}
