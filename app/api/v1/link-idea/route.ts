/**
 * POST /api/v1/link-idea
 *
 * Links a deployed token to its MiniDev project (idea) so that
 * subsequent build-status webhooks can find the deployedTokens row.
 * Also creates the tokenApps row that gates the chat-style build
 * experience (Continue Building button, /app/[id] routes).
 *
 * Called by the x-bot immediately after triggering an app build via
 * minidev-backend /api/internal/idea.
 *
 * Auth: Bearer DEPLOY_API_KEY (same key used by /api/v1/deploy)
 */

import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, tokenApps } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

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
      .set({ minidevIdeaId: minidevProjectId, minidevBuildStatus: "building" })
      .where(sql`lower(${deployedTokens.tokenAddress}) = lower(${tokenAddress})`)
      .returning({
        tokenAddress: deployedTokens.tokenAddress,
        userId: deployedTokens.userId,
        name: deployedTokens.name,
        description: deployedTokens.description,
        imageUrl: deployedTokens.imageUrl,
      });

    if (result.length === 0) {
      return NextResponse.json(
        { error: "Token not found", tokenAddress },
        { status: 404 }
      );
    }

    const token = result[0];

    // Wire the chat-style build experience: insert a tokenApps row so that
    // requireAppCreator can find it and the "Continue Building" button appears.
    // Mirrors what save-idea does for web-UI flows. Idempotent via the
    // minidev_project_id UNIQUE index.
    let tokenAppId: string | null = null;
    try {
      const canonicalAppUrl = `https://${minidevProjectId}.minidev.fun`;
      const newAppId = randomUUID();

      const insertResult = await db
        .insert(tokenApps)
        .values({
          id: newAppId,
          tokenAddress: token.tokenAddress.toLowerCase(),
          addedByUserId: token.userId,
          source: "minidev",
          name: token.name,
          description: token.description ?? null,
          imageUrl: token.imageUrl ?? null,
          url: canonicalAppUrl,
          minidevPreviewUrl: canonicalAppUrl,
          minidevProjectId,
          minidevBuildStatus: "building",
          isPrimary: false,
          sortOrder: 0,
          buildExperienceEnabled: true,
        })
        .onConflictDoNothing({ target: tokenApps.minidevProjectId })
        .returning({ id: tokenApps.id });

      if (insertResult.length > 0) {
        tokenAppId = insertResult[0].id;
      } else {
        // Row already existed (idempotent re-run) — look up the existing id
        const [existing] = await db
          .select({ id: tokenApps.id })
          .from(tokenApps)
          .where(eq(tokenApps.minidevProjectId, minidevProjectId))
          .limit(1);
        if (existing) tokenAppId = existing.id;
      }
    } catch (appErr) {
      // Non-fatal — legacy minidevIdeaId path still works for build-status
      // polling; user just won't see Continue Building until next link attempt.
      console.error("[link-idea] tokenApps insert failed (non-fatal):", appErr);
    }

    return NextResponse.json({
      success: true,
      tokenAddress: token.tokenAddress,
      minidevProjectId,
      tokenAppId,
    });
  } catch (error) {
    console.error("[link-idea] DB update failed:", error);
    return NextResponse.json(
      { error: "Failed to link idea", message: (error as Error).message },
      { status: 500 }
    );
  }
}
