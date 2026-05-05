import { NextRequest } from "next/server";
import { requireAppCreator } from "@/lib/auth/requireAppCreator";
import { proxyToMinidev } from "@/lib/server/minidevForward";

/**
 * PATCH /api/minidev/apps/[appId]/generate
 * Trigger a follow-up generation pass on an existing app project.
 * Body: { prompt, attachments?: string[], conversationHistory? }
 */
export async function PATCH(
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

  if (!body.prompt || typeof body.prompt !== "string") {
    return Response.json({ error: "Missing or invalid 'prompt'" }, { status: 400 });
  }

  const safeAttachments: string[] = Array.isArray(body.attachments)
    ? body.attachments.filter(
        (u: unknown) => typeof u === "string" && /^https?:\/\//i.test(u),
      )
    : [];

  return proxyToMinidev("/api/internal/generate", {
    method: "PATCH",
    body: {
      projectId: auth.app.minidevProjectId,
      creatorWallet: auth.walletAddress,
      prompt: body.prompt,
      attachments: safeAttachments,
      conversationHistory: Array.isArray(body.conversationHistory)
        ? body.conversationHistory
        : undefined,
    },
  });
}
