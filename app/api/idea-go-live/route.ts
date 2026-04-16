import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq } from "drizzle-orm";

const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * POST /api/idea-go-live
 *
 * Proxies the "Go Live" request from the coin page to minidev-backend's
 * /api/internal/go-live endpoint. Verifies the Privy JWT, extracts the
 * wallet address, and passes it along for ownership verification.
 *
 * Body: { projectId: string, apiKeys: Record<string, string> }
 */
export async function POST(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!verifiedUser || !verifiedUser.walletAddress) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: { projectId?: string; apiKeys?: Record<string, string> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.projectId || !body.apiKeys) {
    return NextResponse.json({ error: "Missing required fields: projectId, apiKeys" }, { status: 400 });
  }

  try {
    const res = await fetch(`${MINIDEV_API_URL}/api/internal/go-live`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({
        projectId: body.projectId,
        creatorWallet: verifiedUser.walletAddress,
        apiKeys: body.apiKeys,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    // Update Crystals DB: set minidevBuildStatus to "live"
    try {
      await db.update(deployedTokens)
        .set({ minidevBuildStatus: "live" })
        .where(eq(deployedTokens.minidevIdeaId, body.projectId!));
      console.log("[idea-go-live] Updated minidevBuildStatus to 'live' for project:", body.projectId);
    } catch (dbErr) {
      console.error("[idea-go-live] Failed to update build status:", dbErr);
      // Non-blocking — the go-live itself succeeded
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("[idea-go-live] Failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to go live" },
      { status: 500 }
    );
  }
}
