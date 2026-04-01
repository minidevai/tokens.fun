import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { desc, ilike, or, eq } from "drizzle-orm";

// --- Market Data Helpers ---
async function fetchMarketData(address: string) {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
      next: { revalidate: 60 } // Cache for 1 minute
    });
    const data = await res.json();
    const bestPair = data.pairs?.filter((p: any) => p.chainId === "base")
      .sort((a: any, b: any) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];
    
    return {
      volume24h: bestPair?.volume?.h24 || 0,
      marketCap: bestPair?.marketCap || bestPair?.fdv || 0
    };
  } catch {
    return { volume24h: 0, marketCap: 0 };
  }
}

// --- Social Profile Helpers ---
async function fetchSocialAvatar(farcaster?: string, twitter?: string) {
  if (farcaster) {
    try {
      const res = await fetch(`https://api.warpcast.com/v2/user-by-username?username=${farcaster}`);
      const data = await res.json();
      if (data.result?.user?.pfp?.url) return data.result.user.pfp.url;
    } catch {}
  }
  if (twitter) {
    return `https://unavatar.io/twitter/${twitter}`;
  }
  return null;
}

// --- Main GET Handler ---
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");

  if (!query) return NextResponse.json({ data: [] });
  if (query.length > 100) return NextResponse.json({ data: [], error: "Query too long" }, { status: 400 });

  try {
    const results = await db
      .select({
        token: deployedTokens,
        user: users,
      })
      .from(deployedTokens)
      .leftJoin(users, eq(deployedTokens.userId, users.id))
      .where(
        or(
          ilike(deployedTokens.name, `%${query}%`),
          ilike(deployedTokens.symbol, `%${query}%`)
        )
      )
      .orderBy(desc(deployedTokens.createdAt))
      .limit(15); // Slightly lower limit to ensure fast API response with external fetches

    // Process all external data (Market + Social) in parallel
    const formatted = await Promise.all(
      results.map(async (row) => {
        const [market, liveAvatar] = await Promise.all([
          fetchMarketData(row.token.tokenAddress),
          // Only fetch live avatar if DB doesn't have one
          !row.user?.avatarUrl 
            ? fetchSocialAvatar(row.token.creatorFarcasterUsername || undefined, row.token.creatorTwitterHandle || undefined)
            : Promise.resolve(null)
        ]);

        return {
          tokenAddress: row.token.tokenAddress,
          name: row.token.name,
          symbol: row.token.symbol,
          imageUrl: row.token.imageUrl,
          creatorFarcasterUsername: row.token.creatorFarcasterUsername,
          creatorTwitterHandle: row.token.creatorTwitterHandle,
          // Priority: DB Avatar > Live Fetched Avatar > Null
          creatorAvatar: row.user?.avatarUrl || liveAvatar,
          volume24h: market.volume24h,
          marketCap: market.marketCap,
          user: row.user ? {
            walletAddress: row.user.walletAddress,
            displayName: row.user.displayName,
            avatarUrl: row.user.avatarUrl,
          } : null,
        };
      })
    );

    return NextResponse.json({ data: formatted });
  } catch (error) {
    console.error("Search API Error:", error);
    return NextResponse.json({ data: [] }, { status: 500 });
  }
}