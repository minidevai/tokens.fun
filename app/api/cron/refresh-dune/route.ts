import { NextRequest, NextResponse } from "next/server";
import { refreshPerTokenQueries, refreshMasterQuery } from "@/lib/dune-refresh";

/**
 * GET /api/cron/refresh-dune
 * Manual trigger — refreshes both per-token and master Dune revenue.
 * Protected by CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const start = Date.now();
    const [pt, m] = await Promise.allSettled([
      refreshPerTokenQueries(),
      refreshMasterQuery(),
    ]);

    const perToken = pt.status === "fulfilled" ? pt.value : { error: (pt.reason as Error).message };
    const master   = m.status  === "fulfilled" ? m.value  : { error: (m.reason  as Error).message };
    const ms = Date.now() - start;

    console.log(`[dune] manual refresh done in ${ms}ms | per-token: ${JSON.stringify(perToken)} | master: ${JSON.stringify(master)}`);

    return NextResponse.json({ success: true, ms, perToken, master });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Refresh failed" },
      { status: 500 }
    );
  }
}
