import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * GET /api/minidev/apps/[appId]/jobs/[jobId]
 * Single-shot snapshot of a generation job's state. The backend re-verifies
 * that the jobId actually belongs to the project owned by this wallet, so
 * a malicious appId/jobId mix-and-match can't slip through.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ appId: string; jobId: string }> },
) {
  const { appId, jobId } = await params;
  const auth = await requireAppCreator(req, appId);
  if (auth instanceof Response) return auth;

  return proxyToMinidev(`/api/internal/jobs/${jobId}`, {
    query: { creatorWallet: auth.walletAddress },
  });
}
