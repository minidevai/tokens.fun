import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { referralCodes } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");

    if (!code) {
      return NextResponse.json({ error: "Missing code parameter" }, { status: 400 });
    }

    const normalized = code.toLowerCase();

    const existing = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.code, normalized))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json({
        found: true,
        walletAddress: existing[0].walletAddress,
      });
    }

    return NextResponse.json({ found: false });
  } catch (error) {
    console.error("Failed to lookup referral code:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to lookup referral code" },
      { status: 500 }
    );
  }
}
