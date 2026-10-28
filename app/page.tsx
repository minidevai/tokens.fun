import Nav from "@/components/site/Nav";
import Footer from "@/components/site/Footer";
import Hero from "@/components/home/Hero";
import Leaderboard from "@/components/home/Leaderboard";
import Glow from "@/components/home/Glow";
import { leaderboard } from "@/lib/home/leaderboard";

export const revalidate = 60;

export default async function Home() {
  const rows = await leaderboard();
  return (
    <div style={{ position: "relative", overflow: "hidden", minHeight: "100vh", fontSize: 15 }}>
      <Glow />
      <div style={{ position: "relative" }}>
        <Nav />
        <Hero />
        <main
          style={{
            maxWidth: 1088,
            margin: "0 auto",
            padding: "0 24px 40px",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <Leaderboard rows={rows} />
          <Footer />
        </main>
      </div>
    </div>
  );
}
