import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * GET /api/minidev/apps/[appId]/files
 * List the project's source files (filename + content). Used by the code
 * viewer when we add it; v1 surfaces this only via the export button below.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ appId: string }> },
) {
  const { appId } = await params;
  const auth = await requireAppCreator(req, appId);
  if (auth instanceof Response) return auth;

  return proxyToMinidev(
    `/api/internal/projects/${auth.app.minidevProjectId}/files`,
    { query: { creatorWallet: auth.walletAddress } },
  );
}
