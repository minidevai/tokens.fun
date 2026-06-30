import { NextRequest, NextResponse } from "next/server";
import { sweepFeesToSplits } from "@/lib/services/feeSweepService";

/**
 * Cron / manual: sweep the buyback wallet's accumulated LP-fee tokens to WETH
 * and forward all WETH to the configured 0xSplits buyback contract.
 *
 * Standalone counterpart to the step that runs at the end of collect-fees — use
 * this for a full reconcile (no candidate restriction) or an on-demand run.
 */

export const maxDuration = 60;

const CRON_SECRET = process.env.CRON_SECRET;

export async function GET(request: NextRequest) {
  if (!CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await sweepFeesToSplits({ timeBudgetMs: 45_000 });
    return NextResponse.json(result, { status: result.success ? 200 : 500 });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
