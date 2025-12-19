import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const tokenAddress = searchParams.get("token");

  if (!tokenAddress) {
    return NextResponse.json({ error: "Token address required" }, { status: 400 });
  }

  try {
    // Fetch from Clanker API (server-side, no CORS issues)
    const response = await fetch(
      `https://www.clanker.world/api/tokens?q=${tokenAddress}`,
      {
        headers: {
          "Accept": "application/json",
        },
        next: { revalidate: 60 }, // Cache for 60 seconds
      }
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: "Failed to fetch from Clanker API" },
        { status: response.status }
      );
    }

    const data = await response.json();
    const token = data.data?.[0];

    if (!token) {
      return NextResponse.json({ error: "Token not found" }, { status: 404 });
    }

    return NextResponse.json({
      poolAddress: token.pool_address,
      contractAddress: token.contract_address,
      name: token.name,
      symbol: token.symbol,
      pair: token.pair,
      chainId: token.chain_id,
    });
  } catch (error) {
    console.error("Error fetching pool info:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
