import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { desc, like } from "drizzle-orm";
import { withDbRetry } from "@/lib/db-retry";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const rawLimit = parseInt(searchParams.get("limit") || "20", 10);
  const limit = Number.isNaN(rawLimit) || rawLimit < 1 ? 20 : Math.min(rawLimit, 100);

  try {
    // Fetch from our database
    const tokens = await withDbRetry(() =>
      query
        ? db
            .select()
            .from(deployedTokens)
            .where(like(deployedTokens.tokenAddress, `%${query}%`))
            .orderBy(desc(deployedTokens.createdAt))
            .limit(limit)
        : db
            .select()
            .from(deployedTokens)
            .orderBy(desc(deployedTokens.createdAt))
            .limit(limit),
    );

    // Format response
    const formattedTokens = tokens.map((t) => ({
      contract_address: t.tokenAddress,
      name: t.name,
      symbol: t.symbol,
      description: t.description,
      img_url: t.imageUrl,
      deployed_at: t.createdAt,
      pool_address: t.poolId,
      tx_hash: t.txHash,
    }));

    return NextResponse.json({ data: formattedTokens });
  } catch (error) {
    console.error("Failed to fetch tokens:", error);
    return NextResponse.json(
      { error: "Failed to fetch tokens" },
      { status: 500 }
    );
  }
}
