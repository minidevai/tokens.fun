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

    if (!/^[a-zA-Z0-9]{3,20}$/.test(code)) {
      return NextResponse.json({ available: false, error: "Code must be 3-20 alphanumeric characters" }, { status: 200 });
    }

    const existing = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.code, normalized))
      .limit(1);

    return NextResponse.json({ available: existing.length === 0 });
  } catch (error) {
    console.error("Failed to check referral code:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to check referral code" },
      { status: 500 }
    );
  }
}
