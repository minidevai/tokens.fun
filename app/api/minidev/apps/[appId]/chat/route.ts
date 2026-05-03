import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * POST /api/minidev/apps/[appId]/chat
 *
 * Send a chat message during an active build session. Crystals proxies to
 * minidev /api/internal/chat with the project owner's wallet, which the
 * backend re-verifies before forwarding to the user-facing chat handler.
 *
 * Body: { message, sessionId, attachments?: string[], hasSupabase? }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ appId: string }> },
) {
  const { appId } = await params;
  const auth = await requireAppCreator(req, appId);
  if (auth instanceof Response) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Server-side scheme allow-list — same defense-in-depth the backend
  // applies in chat.ts:381. Strip anything that isn't an http(s) URL.
  const safeAttachments: string[] = Array.isArray(body.attachments)
    ? body.attachments.filter(
        (u: unknown) => typeof u === "string" && /^https?:\/\//i.test(u),
      )
    : [];

  if (!body.message || typeof body.message !== "string") {
    return Response.json({ error: "Missing or invalid 'message'" }, { status: 400 });
  }
  if (!body.sessionId || typeof body.sessionId !== "string") {
    return Response.json({ error: "Missing or invalid 'sessionId'" }, { status: 400 });
  }

  return proxyToMinidev("/api/internal/chat", {
    method: "POST",
    body: {
      projectId: auth.app.minidevProjectId,
      creatorWallet: auth.walletAddress,
      message: body.message,
      sessionId: body.sessionId,
      attachments: safeAttachments,
      hasSupabase: !!body.hasSupabase,
      appType: typeof body.appType === "string" ? body.appType : undefined,
    },
  });
}
