/**
 * POST /api/v1/link-idea
 *
 * Links a deployed token to its MiniDev project (idea) so that
 * subsequent build-status webhooks can find the deployedTokens row.
 *
 * Called by the x-bot immediately after triggering an app build via
 * minidev-backend /api/internal/idea.
 *
 * Auth: Bearer DEPLOY_API_KEY (same key used by /api/v1/deploy)
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { sql } from "drizzle-orm";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY;

export async function POST(request: NextRequest) {
  // Auth
  const authHeader = request.headers.get("authorization");
  const apiKey = authHeader?.replace("Bearer ", "").trim();
  if (!DEPLOY_API_KEY || !apiKey || apiKey !== DEPLOY_API_KEY) {
    return NextResponse.json(
      { error: "Unauthorized", message: "Invalid or missing API key" },
      { status: 401 }
    );
  }

  let body: { tokenAddress?: string; minidevProjectId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { tokenAddress, minidevProjectId } = body;

  if (!tokenAddress || !minidevProjectId) {
    return NextResponse.json(
      { error: "tokenAddress and minidevProjectId are required" },
      { status: 400 }
    );
  }

  try {
    // Case-insensitive match — tokens.fun stores checksummed addresses,
    // bot may send lowercase. lower() on both sides handles any casing.
    const result = await db
      .update(deployedTokens)
      .set({ minidevIdeaId: minidevProjectId })
      .where(sql`lower(${deployedTokens.tokenAddress}) = lower(${tokenAddress})`)
      .returning({ tokenAddress: deployedTokens.tokenAddress });

    if (result.length === 0) {
      return NextResponse.json(
        { error: "Token not found", tokenAddress },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      tokenAddress: result[0].tokenAddress,
      minidevProjectId,
    });
  } catch (error) {
    console.error("[link-idea] DB update failed:", error);
    return NextResponse.json(
      { error: "Failed to link idea", message: (error as Error).message },
      { status: 500 }
    );
  }
}
