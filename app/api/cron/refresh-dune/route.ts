import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/cron/refresh-dune
 * Triggered daily at 12AM by Vercel Cron.
 * Delegates to POST /api/dune to refresh all cached Dune revenue data.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (cronSecret && auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
      console.error("Dune per-token refresh cron failed:", data);
    } else {
      console.log("Dune per-token refresh completed:", data);
    }

    // Also refresh master query revenue for all tokens
    let masterData = null;
    try {
      const masterRes = await fetch(`${baseUrl}/api/dune-revenue`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cronSecret}`,
        },
      });
      masterData = await masterRes.json();
      if (!masterRes.ok) {
        console.error("Dune master revenue refresh failed:", masterData);
      } else {
        console.log("Dune master revenue refresh completed:", masterData);
      }
    } catch (masterErr) {
      console.error("Dune master revenue refresh error:", masterErr);
    }

    return NextResponse.json({
      perToken: data,
      masterRevenue: masterData,
    });
  } catch (error) {
    console.error("Dune refresh cron error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
