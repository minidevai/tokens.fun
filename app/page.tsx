import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Navbar from "@/components/NavBar";
import Section from "@/components/sections/Section";
import LeaderboardClient from "./leaderboard/LeaderboardClient";
import { getOurTokens, getLeaderboardData } from "./lib/api";
import { CardData } from "@/types/card";

export default async function Home() {
  // Fetch our tokens from database
  const [ourTokens, leaderboardData] = await Promise.all([
    getOurTokens(8),
    getLeaderboardData("deployed-at"),
  ]);

  // Use our tokens for all leaderboard tabs
  const initialData = {
    "tx-h24": leaderboardData,
    "market-cap": leaderboardData,
    "deployed-at": leaderboardData,
  };

  return (
    <div className="min-h-screen w-full">
      <Navbar />
      <main className="w-full flex flex-col items-center">
        <Header />

        <Section
          title={
            <img
              src="/images/section_title.png"
              className="h-16 lg:h-20 -ml-3 lg:-ml-5"
              alt="Made with Minidev"
            />
          }
          apps={ourTokens}
          showVerifiedTick={true}
        />

        <Section title="Recent tokens" apps={ourTokens.slice(0, 8)} />

        <div className="w-full max-w-7xl px-4 lg:px-6 mb-20 mx-auto">
          <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
            <div className="p-4 sm:p-8">
              <LeaderboardClient initialData={initialData} />
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
