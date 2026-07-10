import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/apps/credits/record — headless credit top-up, step 2 (TOK-22).
 * Dumb passthrough to minidev-backend, which records the on-chain txHash with EarnKit so its
 * verifier credits the wallet.
 */
export async function POST(request: NextRequest) {
  return proxyAgentApi(request, "/api/v1/apps/credits/record");
}
