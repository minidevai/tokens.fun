import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { desc, like, eq, and } from "drizzle-orm";
import { withDbRetry } from "@/lib/db-retry";
import { isSupportedChainId } from "@/lib/chains/registry";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const rawLimit = parseInt(searchParams.get("limit") || "20", 10);
  const limit = Number.isNaN(rawLimit) || rawLimit < 1 ? 20 : Math.min(rawLimit, 100);
  // Optional chain filter (8453 / 42161). Ignored if absent or unsupported.
  const rawChain = parseInt(searchParams.get("chainId") || "", 10);
  const chainId = isSupportedChainId(rawChain) ? rawChain : undefined;

  try {
    const filters = [
      query ? like(deployedTokens.tokenAddress, `%${query}%`) : undefined,
      chainId ? eq(deployedTokens.chainId, chainId) : undefined,
    ].filter(Boolean);
    const whereClause =
      filters.length > 1 ? and(...filters) : filters.length === 1 ? filters[0] : undefined;

    // Fetch from our database
    const tokens = await withDbRetry(() =>
      db
        .select()
        .from(deployedTokens)
        .where(whereClause)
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
