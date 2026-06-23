import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { referralCodes, users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

export async function POST(request: NextRequest) {
  try {
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser || !verifiedUser.walletAddress) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await request.json();
    // Override identity with verified data
    const code = body.code;
    const walletAddress = verifiedUser.walletAddress;
    const userId = verifiedUser.privyUserId;

    if (!code) {
      return NextResponse.json({ error: "Missing required field: code" }, { status: 400 });
    }

    if (!/^[a-zA-Z0-9]{3,20}$/.test(code)) {
      return NextResponse.json({ error: "Code must be 3-20 alphanumeric characters" }, { status: 400 });
    }

    if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
    }

    const normalized = code.toLowerCase();

    // Resolve the actual user ID - wallet is the identity on tokens.fun
    let resolvedUserId = userId;

    const existingUser = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (existingUser.length === 0) {
      // Check if wallet already exists under a different user ID
      const existingByWallet = await db
        .select()
        .from(users)
        // Case-insensitive: older rows store mixed-case (checksummed) wallets; a
        // plain eq would miss them and create a duplicate user for this wallet.
        .where(sql`lower(${users.walletAddress}) = ${walletAddress.toLowerCase()}`)
        .limit(1);

      if (existingByWallet.length > 0) {
        // Wallet is the identity - use the existing user record
        resolvedUserId = existingByWallet[0].id;
      } else {
        // Create new user record
        await db.insert(users).values({
          id: userId,
          walletAddress,
          privyDid: userId,
          lastLoginAt: new Date(),
        });
      }
    }

    // Check if user already has a referral code
    const existingUserCode = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.userId, resolvedUserId))
      .limit(1);

    if (existingUserCode.length > 0) {
      return NextResponse.json(
        { error: "You already have a referral code", existingCode: existingUserCode[0].code },
        { status: 409 }
      );
    }

    // Check if code is already taken
    const existingCode = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.code, normalized))
      .limit(1);

    if (existingCode.length > 0) {
      return NextResponse.json({ error: "This referral code is already taken" }, { status: 409 });
    }

    // Create the referral code
    await db.insert(referralCodes).values({
      id: nanoid(),
      userId: resolvedUserId,
      code: normalized,
      walletAddress,
    });

    return NextResponse.json({
      success: true,
      code: normalized,
      referralLink: `https://tokens.fun/create?ref=${normalized}`,
    });
  } catch (error) {
    console.error("Failed to create referral code:", error);

    // Handle unique constraint violation (race condition)
    if (error instanceof Error && error.message.includes("unique")) {
      return NextResponse.json({ error: "This referral code is already taken" }, { status: 409 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create referral code" },
      { status: 500 }
    );
  }
}
