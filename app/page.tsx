import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Navbar from "@/components/NavBar";
import Section from "@/components/sections/Section";
import LeaderboardClient from "./leaderboard/LeaderboardClient";
import { getRawTokens, mapToCardData, mapToLeaderboard } from "./lib/api";
import { CardData } from "@/types/card";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import WarningMsg from "@/components/WarningMsg";

// Fetch tokens deployed by us from our database
// async function getOurTokens(): Promise<CardData[]> {
//   try {
//     // Fetch directly from database instead of API route
//     const tokens = await db
//       .select({
//         token: deployedTokens,
//         user: users,
//       })
//       .from(deployedTokens)
//       .leftJoin(users, eq(deployedTokens.userId, users.id))
//       .orderBy(desc(deployedTokens.createdAt))
//       .limit(8);

//     // Fetch market data from Clanker for each token
//     const tokensWithMarketData = await Promise.all(
//       tokens.map(async (row) => {
//         try {
//           const clankerResponse = await fetch(
//             `https://www.clanker.world/api/tokens?q=${row.token.tokenAddress}&includeMarket=true`,
//             {
//               headers: { Accept: "application/json" },
//               next: { revalidate: 60 },
//             }
//           );

//           let marketData = null;
//           let poolAddress = undefined;
//           if (clankerResponse.ok) {
//             const json = await clankerResponse.json();
//             const clankerData = json.data?.find(
//               (t: any) =>
//                 t.contract_address.toLowerCase() ===
//                 row.token.tokenAddress.toLowerCase()
//             );

//             if (clankerData) {
//               const market = clankerData.related?.market;
//               marketData = {
//                 marketCap: market?.marketCap || 0,
//                 volume24h: market?.volume24h || 0,
//                 priceChange24h: market?.priceChangePercent24h || 0,
//               };
//               poolAddress = clankerData.pool_address;
//             }
//           }

//           const mcap = marketData?.marketCap ?? 0;
//           const vol = marketData?.volume24h ?? 0;
//           const change = marketData?.priceChange24h ?? 0;

//           const formatMoney = (n: number) => {
//             if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`;
//             if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
//             return `$${n.toFixed(2)}`;
//           };

//           return {
//             id: row.token.tokenAddress,
//             position: 0,
//             appName: row.token.name || "Unknown Token",
//             symbol: row.token.symbol || "TOKEN",
//             tokenAddress: row.token.tokenAddress,
//             poolAddress: poolAddress,
//             authorHandle:
//               row.user?.email?.split("@")[0] || row.token.symbol || "minidev",
//             authorAvatar: undefined,
//             tokenImage: row.token.imageUrl || undefined,
//             description: row.token.description || "Deployed with Minidev",
//             stats: [
//               { id: "mktcap", label: "MCAP", value: formatMoney(mcap) },
//               { id: "24h", label: "24h Vol", value: formatMoney(vol) },
//               {
//                 id: "24h△",
//                 label: "24h△",
//                 value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%`,
//               },
//             ],
//           } as CardData;
//         } catch (error) {
//           console.error(
//             `Error fetching market data for ${row.token.tokenAddress}:`,
//             error
//           );
//           return {
//             id: row.token.tokenAddress,
//             position: 0,
//             appName: row.token.name || "Unknown Token",
//             symbol: row.token.symbol || "TOKEN",
//             tokenAddress: row.token.tokenAddress,
//             poolAddress: undefined,
//             authorHandle:
//               row.user?.email?.split("@")[0] || row.token.symbol || "minidev",
//             authorAvatar: undefined,
//             tokenImage: row.token.imageUrl || undefined,
//             description: row.token.description || "Deployed with Minidev",
//             stats: [
//               { id: "mktcap", label: "MCAP", value: "$0" },
//               { id: "24h", label: "24h Vol", value: "$0" },
//               { id: "24h△", label: "24h△", value: "0.00%" },
//             ],
//           } as CardData;
//         }
//       })
//     );

//     return tokensWithMarketData;
//   } catch (error) {
//     console.error("Error fetching our tokens:", error);
//     return [];
//   }
// }

export default async function Home() {
  // Fetch raw data on the server
  const [volRaw, mcapRaw, recentRaw] = await Promise.all([
    // const [volRaw, mcapRaw, recentRaw, ourTokens] = await Promise.all([
    getRawTokens("tx-h24"),
    getRawTokens("market-cap"),
    getRawTokens("deployed-at"),
    // getOurTokens(),
  ]);

  // Map to leaderboard format for the table
  const initialData = {
    "tx-h24": volRaw.map(mapToLeaderboard),
    "market-cap": mcapRaw.map(mapToLeaderboard),
    "deployed-at": recentRaw.map(mapToLeaderboard),
  };

  // Map to CardData for the sections
  const volApps = volRaw.map((t, i) => mapToCardData(t, i));

  return (
    <div className="min-h-screen w-full">
      <Navbar />
      <WarningMsg />
      <main className="w-full flex flex-col items-center">
        <Header />

        <Section title="OpenClaw Agents" apps={volApps.slice(0, 8)} />

        {/* <Section
          title={
            <img
              src="/images/section_title.png"
              className="h-16 lg:h-20 -ml-3 lg:-ml-5"
              alt="Made with Minidev"
            />
          }
          apps={ourTokens}
          showVerifiedTick={true}
        /> */}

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
