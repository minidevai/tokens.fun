import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { db } from "@/db";
import { deployedTokens, tokenApps, agentUpdates } from "@/db/schema";
import { eq } from "drizzle-orm";

// Forward-only state rank used to reject webhook writes that would regress a
// live app back to a preview state (e.g. duplicate/retry webhooks arriving
// out of order). Higher = more progressed. Terminal state `failed` is handled
// separately — `failed` can be re-entered only via an explicit retry path.
const STATUS_RANK: Record<string, number> = {
  pending: 0,
  building: 1,
  preview_ready: 2,
  completed: 3,
  live: 4,
};

const WEBHOOK_SECRET = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * POST /api/webhook/build-complete
 * Called by minidev when a build reaches a new status.
 *
 * Body: {
 *   ideaId: string
 *   status: "building" | "preview_ready" | "completed" | "failed"
 *   previewUrl?: string
 *   appUrl?: string
 * }
 */
export async function POST(request: NextRequest) {
  // Verify secret using timing-safe comparison
  const secret = request.headers.get("x-internal-api-key") || "";
  if (!WEBHOOK_SECRET || !secret || secret.length !== WEBHOOK_SECRET.length ||
      !crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(WEBHOOK_SECRET))) {
    console.warn("[webhook/build-complete] unauthorized attempt");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    ideaId: string;
    status: string;
    previewUrl?: string;
    appUrl?: string;
    setupUrl?: string;
    // Agent coin this build belongs to (minidev sends it from the build's
    // project.token_address, which it inherits from the scoped skill key). Lets
    // us CREATE a token_apps row for skill-built apps that were never
    // pre-registered via save-idea/link-idea.
    tokenAddress?: string;
    // The app's own name (e.g. "WalletScope"). Used to label the token_apps row
    // on CREATE so agent apps don't all show as the coin name ("Builder").
    appName?: string;
    // The app's one-line tagline. Gives the card a description subtitle so agent
    // apps render as a uniform two-line card (name + description).
    appDescription?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { ideaId, status, previewUrl, appUrl, setupUrl, tokenAddress, appName, appDescription } = body;

  if (!ideaId || !status) {
    return NextResponse.json({ error: "ideaId and status are required" }, { status: 400 });
  }

  // Validate status enum
  const validStatuses = ["building", "preview_ready", "completed", "failed", "live"];
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` }, { status: 400 });
  }

  // Validate URLs if provided
  const validateUrl = (url: string | undefined) => !url || url.startsWith("https://");
  if (!validateUrl(previewUrl) || !validateUrl(appUrl) || !validateUrl(setupUrl)) {
    return NextResponse.json({ error: "URLs must use https://" }, { status: 400 });
  }

  console.log("[webhook/build-complete] received:", { ideaId, status, previewUrl, appUrl, setupUrl });

  try {
    const updateFields: Record<string, string> = {
      minidevBuildStatus: status,
    };

    if (previewUrl) updateFields.minidevPreviewUrl = previewUrl;
    if (appUrl) updateFields.appUrl = appUrl;
    if (setupUrl) updateFields.minidevSetupUrl = setupUrl;

    // Path 1 — legacy: update the 1:1 fields on deployed_tokens. Kept for
    // backward compat during the rollback window; primary apps that were
    // migrated into token_apps still have deployed_tokens.minidev_idea_id set.
    const legacyResult = await db
      .update(deployedTokens)
      .set(updateFields)
      .where(eq(deployedTokens.minidevIdeaId, ideaId))
      .returning({ tokenAddress: deployedTokens.tokenAddress });

    // Path 2 — multi-app: update the matching token_apps row. This is how
    // non-primary minidev apps (and post-migration primary apps) receive
    // build progress. Keyed by minidev_project_id which POST /apps sets
    // after the idea-generation call succeeds.
    // Applies the forward-only state transition invariant to reject
    // duplicate/late webhooks that would regress live back to preview.
    const existingApp = await db.query.tokenApps.findFirst({
      where: eq(tokenApps.minidevProjectId, ideaId),
      columns: { id: true, minidevBuildStatus: true, url: true, isLive: true },
    });

    let appResult: Array<{ id: string; tokenAddress: string }> = [];
    if (existingApp) {
      const currentRank = STATUS_RANK[existingApp.minidevBuildStatus ?? "pending"] ?? 0;
      const incomingRank = STATUS_RANK[status] ?? 0;
      // `failed` can only apply to apps that haven't yet reached a finished
      // state. Once an app is `completed` or `live`, a late `failed` webhook
      // (retry from minidev, out-of-order delivery) must be dropped — otherwise
      // a live app regresses to minidevBuildStatus='failed' and the admin UI
      // hides it as broken. The forward-only rank check already handles
      // non-failed transitions; here we gate `failed` explicitly.
      const currentIsFinished =
        existingApp.minidevBuildStatus === "completed" ||
        existingApp.minidevBuildStatus === "live";
      const canAdvance =
        status === "failed"
          ? !currentIsFinished
          : incomingRank >= currentRank;

      if (!canAdvance) {
        console.warn(
          "[webhook/build-complete] rejecting backward state transition on token_apps",
          { ideaId, current: existingApp.minidevBuildStatus, incoming: status },
        );
      } else {
        const appUpdate: Record<string, string | boolean | Date | null> = {
          minidevBuildStatus: status,
          updatedAt: new Date(),
        };
        if (previewUrl) appUpdate.minidevPreviewUrl = previewUrl;
        if (setupUrl) appUpdate.minidevSetupUrl = setupUrl;
        // `url` on token_apps is the currently displayable link. Prefer appUrl
        // (production) over previewUrl (preview env) — matches the semantic on
        // deployed_tokens.app_url.
        //
        // The save-idea route seeds `url` with a placeholder
        // `https://tokens.fun/app/<id>` so the NOT-NULL column has a value
        // before the first webhook arrives. Without this carve-out, the
        // earlier `!existingApp.url` check meant the placeholder NEVER got
        // overwritten — every iframe pointed at tokens.fun's own /app/<id>
        // route, which renders the token's coin view, so users saw "the
        // token page in the iframe" instead of their actual deployed app.
        // Treat the placeholder as empty for the purposes of preview URL
        // overwrites.
        const isPlaceholderAppUrl =
          !existingApp.url || existingApp.url.startsWith("https://tokens.fun/app/");
        if (appUrl) appUpdate.url = appUrl;
        else if (previewUrl && isPlaceholderAppUrl) appUpdate.url = previewUrl;

        // Only treat `live` as the creator-owned production state. `completed`
        // is a pre-live finished-build state — the existing token flow at
        // /coin/[id]/go-live treats it the same way. Flipping isLive on
        // `completed` would hide the admin's Go Live button while the app is
        // still on platform keys, and the AppGoLiveForm polling would
        // redirect the creator too early.
        if (status === "live") appUpdate.isLive = true;

        appResult = await db
          .update(tokenApps)
          .set(appUpdate)
          .where(eq(tokenApps.minidevProjectId, ideaId))
          .returning({ id: tokenApps.id, tokenAddress: tokenApps.tokenAddress });
      }
    }

    // CREATE path — skill-built apps (POST /api/v1/apps) are never pre-registered
    // via save-idea/link-idea, so there's no row to update. When minidev sends
    // the build's tokenAddress (inherited from the scoped skill key), create the
    // token_apps row now so the app is tracked to its agent on /agent/[id].
    let createdApp = false;
    if (
      !existingApp &&
      tokenAddress &&
      /^0x[0-9a-fA-F]{40}$/.test(tokenAddress)
    ) {
      const [tok] = await db
        .select({
          userId: deployedTokens.userId,
          name: deployedTokens.name,
        })
        .from(deployedTokens)
        .where(eq(deployedTokens.tokenAddress, tokenAddress.toLowerCase()))
        .limit(1);
      if (tok) {
        const newId = crypto.randomUUID();
        const displayUrl =
          appUrl || previewUrl || `https://tokens.fun/app/${newId}`;
        await db
          .insert(tokenApps)
          .values({
            id: newId,
            tokenAddress: tokenAddress.toLowerCase(),
            addedByUserId: tok.userId,
            source: "minidev",
            name: appName || tok.name || "App",
            description: appDescription ?? null,
            // Agent apps have no per-app logo. Leave imageUrl null so the card
            // renders gradient initials (e.g. "WS") — distinct per app. Using
            // the coin image here made every app under one coin look identical.
            imageUrl: null,
            url: displayUrl,
            minidevProjectId: ideaId,
            minidevPreviewUrl: previewUrl ?? null,
            minidevSetupUrl: setupUrl ?? null,
            minidevBuildStatus: status,
            isPrimary: false,
            sortOrder: 0,
            isLive: status === "live",
            buildExperienceEnabled: true,
          })
          .onConflictDoNothing({ target: tokenApps.minidevProjectId });
        createdApp = true;
      }
    }

    // Auto-log the ship to the "Live from the agent" feed — deterministically,
    // server-side, so it never depends on the agent's brain remembering to
    // post_update (which it can't do while starved). Fires once per app when it
    // goes live; the deterministic id (`ship:<ideaId>`) makes retries a no-op.
    if (
      status === "live" &&
      appName &&
      tokenAddress &&
      /^0x[0-9a-fA-F]{40}$/.test(tokenAddress)
    ) {
      const body = `Shipped ${appName}${appDescription ? ` — ${appDescription}` : ""}. Now live.`;
      await db
        .insert(agentUpdates)
        .values({
          id: `ship:${ideaId}`,
          tokenAddress: tokenAddress.toLowerCase(),
          audience: "traders",
          kind: "ship",
          body,
        })
        .onConflictDoNothing({ target: agentUpdates.id });
    }

    if (
      legacyResult.length === 0 &&
      appResult.length === 0 &&
      !existingApp &&
      !createdApp
    ) {
      console.warn("[webhook/build-complete] no token or token_app found for ideaId:", ideaId);
      return NextResponse.json({ error: "Token not found" }, { status: 404 });
    }

    console.log(
      "[webhook/build-complete] updated",
      { legacy: legacyResult.length, apps: appResult.length, status },
    );
    return NextResponse.json({
      success: true,
      tokenAddress: legacyResult[0]?.tokenAddress ?? appResult[0]?.tokenAddress,
      updated: { legacy: legacyResult.length, apps: appResult.length },
    });
  } catch (error) {
    console.error("[webhook/build-complete] DB error:", error);
    return NextResponse.json({ error: "Database update failed" }, { status: 500 });
  }
}
