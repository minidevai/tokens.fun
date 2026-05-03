import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * GET /api/minidev/apps/[appId]/messages
 * Load full chat history for an app's build session.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ appId: string }> },
) {
  const { appId } = await params;
  const auth = await requireAppCreator(req, appId);
  if (auth instanceof Response) return auth;

  return proxyToMinidev(
    `/api/internal/chat/${auth.app.minidevProjectId}/messages`,
    { query: { creatorWallet: auth.walletAddress } },
  );
}
