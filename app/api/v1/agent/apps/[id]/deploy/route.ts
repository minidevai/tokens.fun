import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

/**
 * POST /api/v1/agent/apps/:id/deploy — submit the keys the human provided
 * (validated against the credential manifest server-side) and trigger redeploy.
 */
export async function POST(request: NextRequest, { params }: { params: Params }) {
  const { id } = await params;
  return proxyAgentApi(request, `/api/v1/agent/apps/${encodeURIComponent(id)}/deploy`);
}
