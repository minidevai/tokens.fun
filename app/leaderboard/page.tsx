import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";
import LeaderboardClient from "./LeaderboardClient";
import { getLeaderboardTokens } from "@/lib/server/leaderboard-read-model";

export const revalidate = 60;

export default async function LeaderboardPage() {
  const [tokensByVolume, tokensByMarketCap, tokensByRevenue] = await Promise.all([
    getLeaderboardTokens({ limit: 100, isAgentToken: false, sortBy: "volume" }),
    getLeaderboardTokens({ limit: 100, isAgentToken: false, sortBy: "marketCap" }),
    getLeaderboardTokens({ limit: 100, isAgentToken: false, sortBy: "revenue" }),
  ]);

  return (
    <div className="min-h-screen w-full bg-bg">
      <Navbar />
      <main className="w-full max-w-7xl mx-auto px-4 lg:px-6 py-8">
        <h1 className="text-3xl lg:text-4xl font-title font-bold text-text mb-8">
          Leaderboard
        </h1>

        <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
          <div className="p-4 sm:p-8">
            <LeaderboardClient
              tokensByVolume={tokensByVolume}
              tokensByMarketCap={tokensByMarketCap}
              tokensByRevenue={tokensByRevenue}
            />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
