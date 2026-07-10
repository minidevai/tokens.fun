import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

/** POST /api/v1/agent/apps — start an agentic build (build-first, keys-at-end). */
export async function POST(request: NextRequest) {
  return proxyAgentApi(request, "/api/v1/agent/apps");
}
