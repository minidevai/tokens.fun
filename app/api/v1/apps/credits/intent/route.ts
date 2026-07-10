import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/apps/credits/intent — headless credit top-up, step 1 (TOK-22).
 * Dumb passthrough to minidev-backend, which resolves the mk_ wallet + creates an EarnKit
 * PaymentIntent server-side (the ek_ tenant key never reaches the agent). Returns
 * { paymentIntentId, splitAddress, amountAtomic }.
 */
export async function POST(request: NextRequest) {
  return proxyAgentApi(request, "/api/v1/apps/credits/intent");
}
