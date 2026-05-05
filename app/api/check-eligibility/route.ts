import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { checkCreatorEligibility } from "@/lib/validation/creatorEligibility";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";
import { count, and, eq, gte } from "drizzle-orm";

export async function POST(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!verifiedUser) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const result = await checkCreatorEligibility({
    twitter: verifiedUser.linkedTwitter
      ? { subject: verifiedUser.linkedTwitter.subject }
      : undefined,
    farcaster: verifiedUser.linkedFarcaster
      ? { fid: verifiedUser.linkedFarcaster.fid }
      : undefined,
    walletAddress: verifiedUser.walletAddress ?? undefined,
  });

  // ── Daily token limit check ───────────────────────────────────────────────
  const maxPerDay = parseInt(process.env.MAX_TOKENS_PER_USER_PER_DAY ?? "2", 10);
  let todayCount = 0;
  if (verifiedUser.walletAddress) {
    const userByWallet = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.walletAddress, verifiedUser.walletAddress.toLowerCase()))
      .limit(1);
    const canonicalUserId = userByWallet[0]?.id ?? verifiedUser.privyUserId;
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const todayRows = await db
      .select({ total: count() })
      .from(deployedTokens)
      .where(
        and(
          eq(deployedTokens.userId, canonicalUserId),
          gte(deployedTokens.createdAt, startOfDay)
        )
      );
    todayCount = todayRows[0]?.total ?? 0;
  }

  const dailyLimitPassed = todayCount < maxPerDay;
  const dailyLimitCheck = {
    passed: dailyLimitPassed,
    reason: dailyLimitPassed
      ? undefined
      : `Daily limit reached (${todayCount}/${maxPerDay} tokens today). Try again tomorrow.`,
  };

  const finalEligible = result.eligible && dailyLimitPassed;

  return NextResponse.json({
    ...result,
    eligible: finalEligible,
    checks: {
      ...result.checks,
      dailyLimit: dailyLimitCheck,
    },
    todayCount,
    maxPerDay,
  });
}
