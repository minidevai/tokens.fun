import { NextRequest, NextResponse } from "next/server";
import { getRevenueSnapshot } from "@/lib/revenue-snapshot";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const contractAddress = searchParams.get("contractAddress");

  if (!contractAddress) {
    return NextResponse.json({ error: "contractAddress required" }, { status: 400 });
  }

  const snapshot = await getRevenueSnapshot(contractAddress);
  if (!snapshot) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  return NextResponse.json(snapshot);
}
