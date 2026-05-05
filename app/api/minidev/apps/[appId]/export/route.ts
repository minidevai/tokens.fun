import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * GET /api/minidev/apps/[appId]/export
 * Stream a zip of the generated source code. Lets the creator download
 * their app to keep building offline / move it elsewhere.
 *
 * The proxy passes through application/zip + content-disposition from
 * the backend so the browser triggers a real download with the project
 * name as filename.
 */
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ appId: string }> },
) {
  const { appId } = await params;
  const auth = await requireAppCreator(req, appId);
  if (auth instanceof Response) return auth;

  return proxyToMinidev(
    `/api/internal/projects/${auth.app.minidevProjectId}/export`,
    { query: { creatorWallet: auth.walletAddress } },
  );
}
