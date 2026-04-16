import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

/**
 * Get token data from our database by contract address
 * This includes tokenomics data like devBuy and vault that we store
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const contractAddress = searchParams.get("contractAddress");

    if (!contractAddress) {
      return NextResponse.json(
        { error: "contractAddress parameter is required" },
        { status: 400 }
      );
    }

    // Query database for token (case-insensitive via SQL lower())
    const tokens = await db
      .select()
      .from(deployedTokens)
      .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${contractAddress})`)
      .limit(1);

    if (tokens.length === 0) {
      return NextResponse.json(
        { error: "Token not found in database" },
        { status: 404 }
      );
    }

    const token = tokens[0];
    
    console.log("[our-token API] Found token:", token.tokenAddress);
    console.log("[our-token API] deployerAddress from DB:", token.deployerAddress);

    return NextResponse.json({
      success: true,
      data: {
        tokenAddress: token.tokenAddress,
        name: token.name,
        symbol: token.symbol,
        description: token.description,
        imageUrl: token.imageUrl,
        devBuyEthAmount: token.devBuyEthAmount,
        vaultPercentage: token.vaultPercentage,
        vaultLockupDays: token.vaultLockupSeconds ? Math.floor(token.vaultLockupSeconds / 86400).toString() : null,
        deployedAt: token.createdAt,
        txHash: token.txHash,
        deployerAddress: token.deployerAddress,
        // ClankerV4 specific fields
        poolId: token.poolId,
        poolHook: token.poolHook,
        locker: token.locker,
        feeType: token.feeType,
        tokenAdmin: token.tokenAdmin,
        pairedToken: token.pairedToken,
        mevModule: token.mevModule,
        blockNumber: token.blockNumber?.toString(),
        // Reward/beneficiary recipients
        rewardRecipients: token.rewardRecipients,
        // Creator social fields
        creatorFarcasterFid: token.creatorFarcasterFid,
        creatorFarcasterUsername: token.creatorFarcasterUsername,
        creatorTwitterHandle: token.creatorTwitterHandle,
        // External app
        appUrl: token.appUrl,
        category: token.category,
        // Minidev build tracking
        minidevIdeaId: token.minidevIdeaId,
        minidevBuildStatus: token.minidevBuildStatus,
        minidevPreviewUrl: token.minidevPreviewUrl,
        // Token source & Dune revenue
        tokenSource: token.tokenSource,
        duneQueryIds: token.duneQueryIds,
        duneRevenueColumn: token.duneRevenueColumn,
        duneRevenueCached: token.duneRevenueCached,
      },
    });
  } catch (error) {
    console.error("Failed to fetch token from database:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch token",
      },
      { status: 500 }
    );
  }
}


