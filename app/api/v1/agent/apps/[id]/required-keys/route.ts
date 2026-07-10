import { NextRequest } from "next/server";
import { proxyAgentApi } from "@/lib/minidevAgentProxy";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

/** GET /api/v1/agent/apps/:id/required-keys — the app's credential manifest. */
export async function GET(request: NextRequest, { params }: { params: Params }) {
  const { id } = await params;
  return proxyAgentApi(
    request,
    `/api/v1/agent/apps/${encodeURIComponent(id)}/required-keys`,
  );
}
