import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

/**
 * GET /api/app-status?contractAddress=0x...
 * Reads build status directly from DB — no minidev API calls.
 * Updated by the webhook at /api/webhook/build-complete.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const contractAddress = searchParams.get("contractAddress");

  if (!contractAddress) {
    return NextResponse.json({ error: "contractAddress required" }, { status: 400 });
  }

  try {
    const tokens = await db
      .select({
        buildStatus: deployedTokens.minidevBuildStatus,
        previewUrl: deployedTokens.minidevPreviewUrl,
        appUrl: deployedTokens.appUrl,
        setupUrl: deployedTokens.minidevSetupUrl,
      })
      .from(deployedTokens)
      .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${contractAddress})`)
      .limit(1);

    if (tokens.length === 0) {
      return NextResponse.json({ status: "not_found" });
    }

    const { buildStatus, previewUrl, appUrl, setupUrl } = tokens[0];

    console.log(`[app-status] ${contractAddress} → status=${buildStatus}, previewUrl=${previewUrl ? 'yes' : 'no'}, appUrl=${appUrl ? 'yes' : 'no'}, setupUrl=${setupUrl ? 'yes' : 'no'}`);

    return NextResponse.json({
      status: buildStatus ?? "pending",
      previewUrl: previewUrl ?? null,
      appUrl: appUrl ?? null,
      setupUrl: setupUrl ?? null,
    });
  } catch (error) {
    console.error("[app-status] DB error:", error);
    return NextResponse.json({ error: "Failed to fetch status" }, { status: 500 });
  }
}
