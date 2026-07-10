import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

/** GET /api/v1/agent — agent API self-documentation (proxied to minidev-backend). */
export async function GET(request: NextRequest) {
  return proxyAgentApi(request, "/api/v1/agent");
}
