import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { evaluateSponsorship } from "@/lib/launch/evaluateSponsorship";

/**
 * Server-authoritative check for whether the caller's next launch would be gas-
 * sponsored. UX only — the client uses this to choose the launch flow; the
 * sponsored deploy endpoint re-evaluates and enforces. Never trusts the client.
 */
export async function POST(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!verifiedUser || !verifiedUser.walletAddress) {
    return NextResponse.json({ eligible: false, reason: "unauthenticated", remaining: 0 });
  }
  const decision = await evaluateSponsorship({ linkedTwitter: verifiedUser.linkedTwitter ?? null });
  return NextResponse.json(decision);
}
