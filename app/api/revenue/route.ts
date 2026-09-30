import { NextRequest, NextResponse } from "next/server";
import { getRevenueSnapshot } from "@/lib/revenue-snapshot";
import { getPlatformRevenue } from "@/lib/fees/read";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const contractAddress = searchParams.get("contractAddress");

  // Read-only: platform revenue comes from fee_events; this route never writes.
  if (!contractAddress) {
    try {
      return NextResponse.json({ platform: await getPlatformRevenue() });
    } catch (err) {
      console.error("[api/revenue] platform revenue read failed:", err);
      return NextResponse.json({ error: "Failed to read platform revenue" }, { status: 500 });
    }
  }

  const snapshot = await getRevenueSnapshot(contractAddress);
  if (!snapshot) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  // Per-token on-chain snapshot (admin pending/claimable fees) + platform total.
  return NextResponse.json({ ...snapshot, platform: await getPlatformRevenue().catch((err) => {
      console.error("[api/revenue] platform revenue read failed:", err);
      return null;
    }) });
}
