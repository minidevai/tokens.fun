import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/apps/credits — the caller's remaining credit balance (mk_-authed).
 * Used by the MCP `check_credits` tool.
 */
export async function GET(request: NextRequest) {
  return proxyAgentApi(request, "/api/v1/apps/credits");
}
