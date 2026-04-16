import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

const WEBHOOK_SECRET = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * POST /api/webhook/build-complete
 * Called by minidev when a build reaches a new status.
 *
 * Body: {
 *   ideaId: string
 *   status: "building" | "preview_ready" | "completed" | "failed"
 *   previewUrl?: string
 *   appUrl?: string
 * }
 */
export async function POST(request: NextRequest) {
  // Verify secret using timing-safe comparison
  const secret = request.headers.get("x-internal-api-key") || "";
  if (!WEBHOOK_SECRET || !secret || secret.length !== WEBHOOK_SECRET.length ||
      !crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(WEBHOOK_SECRET))) {
    console.warn("[webhook/build-complete] unauthorized attempt");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    ideaId: string;
    status: string;
    previewUrl?: string;
    appUrl?: string;
    setupUrl?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { ideaId, status, previewUrl, appUrl, setupUrl } = body;

  if (!ideaId || !status) {
    return NextResponse.json({ error: "ideaId and status are required" }, { status: 400 });
  }

  // Validate status enum
  const validStatuses = ["building", "preview_ready", "completed", "failed", "live"];
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` }, { status: 400 });
  }

  // Validate URLs if provided
  const validateUrl = (url: string | undefined) => !url || url.startsWith("https://");
  if (!validateUrl(previewUrl) || !validateUrl(appUrl) || !validateUrl(setupUrl)) {
    return NextResponse.json({ error: "URLs must use https://" }, { status: 400 });
  }

  console.log("[webhook/build-complete] received:", { ideaId, status, previewUrl, appUrl, setupUrl });

  try {
    const updateFields: Record<string, string> = {
      minidevBuildStatus: status,
    };

    if (previewUrl) updateFields.minidevPreviewUrl = previewUrl;
    if (appUrl) updateFields.appUrl = appUrl;
    if (setupUrl) updateFields.minidevSetupUrl = setupUrl;

    const result = await db
      .update(deployedTokens)
      .set(updateFields)
      .where(eq(deployedTokens.minidevIdeaId, ideaId))
      .returning({ tokenAddress: deployedTokens.tokenAddress });

    if (result.length === 0) {
      console.warn("[webhook/build-complete] no token found for ideaId:", ideaId);
      return NextResponse.json({ error: "Token not found" }, { status: 404 });
    }

    console.log("[webhook/build-complete] updated token:", result[0].tokenAddress, "status:", status);
    return NextResponse.json({ success: true, tokenAddress: result[0].tokenAddress });
  } catch (error) {
    console.error("[webhook/build-complete] DB error:", error);
    return NextResponse.json({ error: "Database update failed" }, { status: 500 });
  }
}
