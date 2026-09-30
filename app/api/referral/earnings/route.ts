import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, inArray, or, sql } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { getReferrerEarnings } from "@/lib/fees/read";

export async function GET(request: NextRequest) {
  try {
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    // Use verified wallet — don't trust query params for identity
    const walletAddress = verifiedUser.walletAddress;

    // fee_events is the source of truth: every token this wallet earned on is
    // listed, even if no deployed_tokens row matched.
    const earned = await getReferrerEarnings(walletAddress);

    // Metadata + gross fees for referred tokens and for every earned token.
    const earnedAddresses = [...earned.keys()];
    const meta = await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        name: deployedTokens.name,
        symbol: deployedTokens.symbol,
        imageUrl: deployedTokens.imageUrl,
        feesGeneratedUsd: deployedTokens.feesGeneratedUsd,
      })
      .from(deployedTokens)
      .where(
        earnedAddresses.length > 0
          ? or(
              eq(deployedTokens.referrerWallet, walletAddress),
              inArray(sql`lower(${deployedTokens.tokenAddress})`, earnedAddresses),
            )
          : eq(deployedTokens.referrerWallet, walletAddress),
      );

    const byAddress = new Map(meta.map((m) => [m.tokenAddress.toLowerCase(), m]));
    const addresses = new Set<string>([...byAddress.keys(), ...earnedAddresses]);

    let totalEarnings = 0;
    let unpricedEvents = 0;
    const tokens = [...addresses].map((addr) => {
      const m = byAddress.get(addr);
      const e = earned.get(addr);
      const referralEarning = e?.usd ?? 0;
      const unpriced = e?.unpriced ?? 0;
      totalEarnings += referralEarning;
      unpricedEvents += unpriced;

      return {
        tokenAddress: m?.tokenAddress ?? addr,
        name: m?.name ?? null,
        symbol: m?.symbol ?? null,
        imageUrl: m?.imageUrl ?? null,
        revenue: Number(m?.feesGeneratedUsd || 0),
        referralEarning,
        unpricedEvents: unpriced,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        totalEarnings,
        unpricedEvents,
        tokenCount: tokens.length,
        tokens,
      },
    });
  } catch (error) {
    console.error("Failed to fetch referral earnings:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch referral earnings",
      },
      { status: 500 }
    );
  }
}
