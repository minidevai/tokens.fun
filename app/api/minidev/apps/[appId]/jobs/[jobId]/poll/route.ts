import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * GET /api/minidev/apps/[appId]/jobs/[jobId]/poll
 * Long-poll: returns when the job becomes terminal or the timeout hits
 * (whichever first). Backend default is 30s; we cap maxDuration above
 * that so Vercel's function timeout doesn't slice the response.
 */
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ appId: string; jobId: string }> },
) {
  const { appId, jobId } = await params;
  const auth = await requireAppCreator(req, appId);
  if (auth instanceof Response) return auth;

  const url = new URL(req.url);
  const timeout = url.searchParams.get("timeout") ?? "30000";

  return proxyToMinidev(`/api/internal/jobs/${jobId}/poll`, {
    query: { creatorWallet: auth.walletAddress, timeout },
  });
}
