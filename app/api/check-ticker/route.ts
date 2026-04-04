import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { sql } from "drizzle-orm";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY || "";

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "");

  if (!apiKey || !DEPLOY_API_KEY || !timingSafeCompare(apiKey, DEPLOY_API_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol");

  if (!symbol) {
    return NextResponse.json({ error: "symbol is required" }, { status: 400 });
  }

  try {
    const rows = await db
      .select({ id: deployedTokens.id })
      .from(deployedTokens)
      .where(sql`UPPER(${deployedTokens.symbol}) = UPPER(${symbol})`)
      .limit(1);

    return NextResponse.json({ available: rows.length === 0 });
  } catch (error) {
    console.error("[check-ticker] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
