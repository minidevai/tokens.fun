import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/cron/refresh-dune
 * Triggered daily at 12AM by Vercel Cron.
 * Delegates to POST /api/dune to refresh all cached Dune revenue data.
 */
export async function GET(request: NextRequest) {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const cronSecret = process.env.CRON_SECRET || "";

    const res = await fetch(`${baseUrl}/api/dune`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cronSecret}`,
      },
    });

    const data = await res.json();

    if (!res.ok) {
      console.error("Dune refresh cron failed:", data);
      return NextResponse.json(
        { error: "Dune refresh failed", details: data },
        { status: 500 }
      );
    }

    console.log("Dune refresh cron completed:", data);
    return NextResponse.json(data);
  } catch (error) {
    console.error("Dune refresh cron error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
