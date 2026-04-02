import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { sql } from "drizzle-orm";

const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * GET /api/app-status?contractAddress=0x...
 *
 * Reads build status from DB (fast path). If the DB status is still
 * stale (pending/building) but minidevIdeaId is set, syncs directly
 * from minidev and updates the DB before returning — self-healing for
 * cases where the webhook fired before minidevIdeaId was linked.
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
        minidevIdeaId: deployedTokens.minidevIdeaId,
      })
      .from(deployedTokens)
      .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${contractAddress})`)
      .limit(1);

    if (tokens.length === 0) {
      return NextResponse.json({ status: "not_found" });
    }

    let { buildStatus, previewUrl, appUrl, setupUrl, minidevIdeaId } = tokens[0];

    // Self-heal: if DB status is stale but we have a minidevIdeaId,
    // fetch live status from minidev and sync back to DB
    const isStale = !buildStatus || buildStatus === "pending" || buildStatus === "building";
    if (isStale && minidevIdeaId && MINIDEV_API_KEY) {
      try {
        const res = await fetch(
          `${MINIDEV_API_URL}/api/internal/build-status/${minidevIdeaId}`,
          { headers: { "x-internal-api-key": MINIDEV_API_KEY }, cache: "no-store" }
        );
        if (res.ok) {
          const live = await res.json() as {
            buildStatus?: string;
            previewUrl?: string | null;
            appUrl?: string | null;
          };

          const newStatus   = live.buildStatus  ?? buildStatus;
          const newPreview  = live.previewUrl   ?? previewUrl;
          const newAppUrl   = live.appUrl       ?? appUrl;

          // Only write back if something actually changed
          if (newStatus !== buildStatus || newPreview !== previewUrl || newAppUrl !== appUrl) {
            await db.update(deployedTokens)
              .set({
                minidevBuildStatus: newStatus ?? undefined,
                minidevPreviewUrl:  newPreview ?? undefined,
                appUrl:             newAppUrl  ?? undefined,
              })
              .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${contractAddress})`);

            buildStatus = newStatus;
            previewUrl  = newPreview;
            appUrl      = newAppUrl;

            console.log(`[app-status] synced from minidev: ${contractAddress} → ${buildStatus}`);
          }
        }
      } catch (err) {
        // Non-fatal — return whatever we have from DB
        console.warn("[app-status] minidev sync failed:", (err as Error).message);
      }
    }

    console.log(`[app-status] ${contractAddress} → status=${buildStatus}, previewUrl=${previewUrl ? "yes" : "no"}, appUrl=${appUrl ? "yes" : "no"}`);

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
