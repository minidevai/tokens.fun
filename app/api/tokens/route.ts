import { NextRequest, NextResponse } from "next/server";

const CLANKER_API = "https://www.clanker.world/api/tokens";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  // Forward all query params to Clanker API
  const params = new URLSearchParams();
  searchParams.forEach((value, key) => {
    params.set(key, value);
  });

  const url = `${CLANKER_API}?${params.toString()}`;
  console.log("[API] Fetching:", url);

  try {
    const res = await fetch(url, {
      headers: {
        "Content-Type": "application/json",
      },
      next: { revalidate: 60 },
    });

    if (!res.ok) {
      console.error("[API] Clanker error:", res.status);
      return NextResponse.json(
        { error: `Clanker API error: ${res.status}` },
        { status: res.status }
      );
    }

    const data = await res.json();
    
    // Log first token's market data for debugging
    if (data.data?.[0]) {
      const t = data.data[0];
      console.log("[API] Sample token:", {
        name: t.name,
        symbol: t.symbol,
        priceUsd: t.priceUsd,
        market: t.related?.market,
      });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to fetch from Clanker:", error);
    return NextResponse.json(
      { error: "Failed to fetch tokens" },
      { status: 500 }
    );
  }
}
