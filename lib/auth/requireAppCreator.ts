import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tokenApps, users } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * Gate a route to the creator of a token_apps row.
 *
 * For tokens.fun-launched apps, "creator" = the wallet recorded as
 * `tokenApps.addedByUserId → users.walletAddress`. That row is set by the
 * /api/save-idea path to the verified Privy wallet that signed the launch,
 * so the wallet is the durable identity even if other fields churn.
 *
 * Also enforces `app.buildExperienceEnabled === true` — the new chat-style
 * build flow is only exposed for apps created via the new path. Legacy
 * form-only apps return 404 (not 403) so we don't leak the build URL's
 * existence to non-eligible apps.
 *
 * The 404-vs-403 split:
 *  - app does not exist        → 404
 *  - viewer ≠ creator          → 403 (wrong wallet on a real app)
 *  - app exists but legacy     → 404 (don't acknowledge the route shape)
 *  - app missing minidev link  → 404 (external apps have no chat surface)
 *
 * Returns either a structured NextResponse error or the resolved
 * { walletAddress, app } the caller forwards to minidev-backend.
 */

export type AppCreatorContext = {
  walletAddress: string;
  app: {
    id: string;
    minidevProjectId: string;
    tokenAddress: string;
    name: string;
    source: string;
    buildExperienceEnabled: boolean;
  };
};

export async function requireAppCreator(
  req: NextRequest,
  appId: string,
): Promise<AppCreatorContext | NextResponse> {
  const authHeader = req.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser?.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const viewerWallet = privyUser.walletAddress.toLowerCase();

  // Single join: app row + creator user (for wallet comparison)
  const [row] = await db
    .select({
      app: {
        id: tokenApps.id,
        minidevProjectId: tokenApps.minidevProjectId,
        tokenAddress: tokenApps.tokenAddress,
        name: tokenApps.name,
        source: tokenApps.source,
        buildExperienceEnabled: tokenApps.buildExperienceEnabled,
      },
      creatorWallet: users.walletAddress,
    })
    .from(tokenApps)
    .innerJoin(users, eq(tokenApps.addedByUserId, users.id))
    .where(eq(tokenApps.id, appId))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Apps that pre-date the chat-style flow OR external apps without a
  // minidev project don't get the build experience routes — return 404
  // rather than acknowledging route shape.
  if (
    !row.app.buildExperienceEnabled ||
    row.app.source !== "minidev" ||
    !row.app.minidevProjectId
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Real wrong-wallet → 403 (the app exists, the requester just isn't its creator)
  const creatorWallet = row.creatorWallet?.toLowerCase();
  if (!creatorWallet || creatorWallet !== viewerWallet) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return {
    walletAddress: viewerWallet,
    app: {
      id: row.app.id,
      minidevProjectId: row.app.minidevProjectId,
      tokenAddress: row.app.tokenAddress,
      name: row.app.name,
      source: row.app.source,
      buildExperienceEnabled: row.app.buildExperienceEnabled,
    },
  };
}
