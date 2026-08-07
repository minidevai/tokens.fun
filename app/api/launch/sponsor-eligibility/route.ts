import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { evaluateSponsorship } from "@/lib/launch/evaluateSponsorship";
import { isSupportedChain, DEFAULT_CHAIN_ID } from "@/lib/chains/registry";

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
  // The target chain drives the per-chain gas-wallet check. Client sends it; a
  // missing/unsupported value falls back to the default chain (Base).
  let chainId = DEFAULT_CHAIN_ID;
  try {
    const body = (await request.json()) as { chainId?: unknown };
    const n = Number(body?.chainId);
    if (isSupportedChain(n)) chainId = n;
  } catch {
    // no body / not JSON — keep the default chain
  }
  const decision = await evaluateSponsorship(
    { linkedTwitter: verifiedUser.linkedTwitter ?? null },
    chainId,
  );
  return NextResponse.json(decision);
}
