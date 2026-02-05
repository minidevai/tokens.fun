import Navbar from "@/components/NavBar";
import Footer from "@/components/Footer";
import LeaderboardClient from "./LeaderboardClient";
import { getLeaderboardData } from "@/app/lib/api";

export default async function LeaderboardPage() {
  // Fetch all data on the server using getLeaderboardData
  const [volData, mcapData, recentData] = await Promise.all([
    getLeaderboardData("tx-h24"),
    getLeaderboardData("market-cap"),
    getLeaderboardData("deployed-at"),
  ]);

  const initialData = {
    "tx-h24": volData,
    "market-cap": mcapData,
    "deployed-at": recentData,
  };

  return (
    <div className="min-h-screen w-full bg-bg">
      <Navbar />
      <main className="w-full max-w-7xl mx-auto px-4 lg:px-6 py-8">
        <h1 className="text-3xl lg:text-4xl font-title font-bold text-text mb-8">
          Leaderboard
        </h1>

        <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
          <div className="p-4 sm:p-8">
            <LeaderboardClient initialData={initialData} />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
