import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { desc, like, eq, and, type SQL } from "drizzle-orm";
import { withDbRetry } from "@/lib/db-retry";
import { isSupportedChain } from "@/lib/chains/registry";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const rawLimit = parseInt(searchParams.get("limit") || "20", 10);
  const limit = Number.isNaN(rawLimit) || rawLimit < 1 ? 20 : Math.min(rawLimit, 100);

  // Optional chain filter: only applied when a supported chainId is passed, so
  // existing callers (search) that omit it are unaffected.
  const rawChainId = parseInt(searchParams.get("chainId") || "", 10);
  const conditions: SQL[] = [];
  if (query) conditions.push(like(deployedTokens.tokenAddress, `%${query}%`));
  if (isSupportedChain(rawChainId)) conditions.push(eq(deployedTokens.chainId, rawChainId));
  const whereClause =
    conditions.length === 0 ? undefined : conditions.length === 1 ? conditions[0] : and(...conditions);

  try {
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
