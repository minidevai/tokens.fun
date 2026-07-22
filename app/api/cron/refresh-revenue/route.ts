import { NextRequest, NextResponse } from "next/server";
import { refreshRevenue } from "@/lib/revenue-refresh";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

/**
 * GET /api/cron/refresh-revenue
 * Manual trigger — refreshes Doppler fee revenue caches from chain logs.
 * Protected by CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!cronSecret || !timingSafeCompare(auth ?? "", `Bearer ${cronSecret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const start = Date.now();
    const revenue = await refreshRevenue();
    const ms = Date.now() - start;

    console.log(`[revenue] manual refresh done in ${ms}ms | doppler-fees: ${JSON.stringify(revenue)}`);

    return NextResponse.json({ success: true, ms, revenue });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Refresh failed" },
      { status: 500 }
    );
  }
}
