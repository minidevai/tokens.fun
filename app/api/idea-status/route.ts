import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * GET /api/idea-status?projectId=xxx
 *
 * Proxies idea generation status from minidev-backend.
 * Returns requiredKeys only for authenticated users (go-live page).
 * Unauthenticated users only see status and previewUrl.
 */
export async function GET(request: NextRequest) {
  const projectId = request.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return NextResponse.json({ error: "Missing projectId" }, { status: 400 });
  }

  // Check if user is authenticated (optional — status is public, requiredKeys need auth)
  const verifiedUser = await verifyPrivyToken(request.headers.get("authorization")).catch(() => null);

  try {
    const res = await fetch(`${MINIDEV_API_URL}/api/internal/idea-status/${projectId}`, {
      headers: {
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      cache: "no-store",
    });

    const data = await res.json();

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    // Strip requiredKeys for unauthenticated requests
    if (!verifiedUser && data.requiredKeys) {
      delete data.requiredKeys;
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("[idea-status] Failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch status" },
      { status: 500 }
    );
  }
}
