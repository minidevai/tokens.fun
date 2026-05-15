import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tokenApps } from "@/db/schema";
import { requireTokenCreator } from "@/lib/auth/requireTokenCreator";

type Params = Promise<{ tokenAddress: string; appId: string }>;

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * POST /api/v1/coin/[tokenAddress]/apps/[appId]/go-live
 *
 * Creator-only. Per-app go-live for minidev-source apps.
 *
 * Flow:
 *   1. Verify wallet == token creator.
 *   2. Load the token_apps row; reject if not minidev or no project_id yet.
 *   3. Proxy to minidev-backend's /api/internal/go-live with the creator's
 *      supplied API keys. The keys replace the platform's preview keys for
 *      this specific project.
 *   4. Mark the token_apps row as building; the webhook flips is_live=true
 *      and url=<production_url> when minidev finishes the redeploy.
 *
 * This is the per-app equivalent of /api/idea-go-live (which is scoped to
 * the token's primary minidev idea). Per-app semantics: each minidev-built
 * secondary app can have its OWN production keys and its OWN live state,
 * independent of the token's primary app.
 *
 * Body: { apiKeys: Record<string, string> }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress, appId } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  const auth = await requireTokenCreator(request, lowerAddress);
  if (auth instanceof NextResponse) return auth;

  let body: { apiKeys?: Record<string, string> };
  try {
    body = (await request.json()) as { apiKeys?: Record<string, string> };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.apiKeys || typeof body.apiKeys !== "object") {
    return NextResponse.json(
      { error: "apiKeys object required" },
      { status: 400 },
    );
  }

  // Load the app. Must belong to this token, must be minidev-source, and
  // must have a minidev_project_id populated.
  const app = await db.query.tokenApps.findFirst({
    where: eq(tokenApps.id, appId),
    columns: {
      id: true,
      tokenAddress: true,
      source: true,
      minidevProjectId: true,
      isLive: true,
    },
  });
  if (!app || app.tokenAddress.toLowerCase() !== lowerAddress) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }
  if (app.source !== "minidev") {
    return NextResponse.json(
      {
        error:
          "Go-live only applies to minidev-generated apps. External apps manage their own deployment.",
      },
      { status: 400 },
    );
  }
  if (!app.minidevProjectId) {
    return NextResponse.json(
      {
        error:
          "This app hasn't finished its initial build yet. Wait for the preview to be ready before going live.",
      },
      { status: 409 },
    );
  }
  // The previous 409-on-already-live gate was removed 2026-05-15. The new
  // always-on keys side-panel (in the Continue Building flow) needs to be
  // able to UPDATE keys on apps that are already live — every save triggers
  // a redeploy with the new keys, per the spec. The minidev-backend's
  // /api/internal/go-live route is the source of truth for whether a given
  // request is acceptable; we forward all valid creator-authorized requests
  // and let the backend handle idempotency / redeploy logic.

  try {
    const res = await fetch(`${MINIDEV_API_URL}/api/internal/go-live`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({
        projectId: app.minidevProjectId,
        creatorWallet: auth.walletAddress,
        apiKeys: body.apiKeys,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    // Minidev accepted (202 deploying). Mark as building so UI polls for
    // completion; the build-complete webhook flips is_live + url to the
    // production URL when minidev finishes.
    try {
      await db
        .update(tokenApps)
        .set({ minidevBuildStatus: "building", updatedAt: new Date() })
        .where(eq(tokenApps.id, appId));
    } catch (dbErr) {
      console.error(
        "[app go-live] Failed to mark app as building (non-fatal):",
        dbErr,
      );
    }

    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    console.error("[app go-live] fetch to minidev-backend failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to go live" },
      { status: 502 },
    );
  }
}
