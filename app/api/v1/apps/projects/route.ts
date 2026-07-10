import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/apps/projects — list the caller's apps (mk_-authed). The
 * limit/offset query params are forwarded to minidev-backend. Used by the MCP
 * `list_apps` tool.
 */
export async function GET(request: NextRequest) {
  return proxyAgentApi(request, "/api/v1/apps/projects");
}
