import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens, tokenApps, users } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://tokens.fun";

export async function POST(request: NextRequest) {
  // Authenticate
  const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!verifiedUser || !verifiedUser.walletAddress) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body!: Record<string, unknown>;

  try {
    body = await request.json();
  } catch (parseError) {
    Sentry.captureException(parseError, {
      tags: { route: "save-idea", phase: "json-parse" },
    });
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Override identity with verified data
  body.creatorWallet = verifiedUser.walletAddress;

  // Enrich with creator social handles from the deployed token (used by the generated app's Footer)
  if (body.tokenAddress && typeof body.tokenAddress === "string") {
    try {
      const [tokenRow] = await db
        .select({
          creatorFarcasterUsername: deployedTokens.creatorFarcasterUsername,
          creatorTwitterHandle: deployedTokens.creatorTwitterHandle,
        })
        .from(deployedTokens)
        .where(eq(deployedTokens.tokenAddress, body.tokenAddress.toLowerCase()));
      if (tokenRow?.creatorFarcasterUsername && !body.creatorFarcaster) {
        body.creatorFarcaster = tokenRow.creatorFarcasterUsername;
      }
      if (tokenRow?.creatorTwitterHandle && !body.creatorTwitter) {
        body.creatorTwitter = tokenRow.creatorTwitterHandle;
      }
    } catch (lookupErr) {
      console.error("[save-idea] failed to look up creator socials:", lookupErr);
    }
  }

  Sentry.setContext("idea", {
    tokenAddress: body.tokenAddress,
    tokenName: body.tokenName,
    tokenSymbol: body.tokenSymbol,
    slug: body.slug,
    creatorWallet: body.creatorWallet,
    verifiedUser: verifiedUser.privyUserId,
  });

  try {
    console.log("[save-idea] sending to minidev:", MINIDEV_API_URL, "tokenAddress:", body.tokenAddress);

    const webhookUrl = `${BASE_URL}/api/webhook/build-complete`;

    const res = await fetch(`${MINIDEV_API_URL}/api/internal/idea`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({
        ...body,
        webhookUrl,
        webhookSecret: MINIDEV_API_KEY,
      }),
    });

    const text = await res.text();
    console.log("[save-idea] minidev response status:", res.status, "body:", text.slice(0, 500));

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      Sentry.captureMessage("save-idea: minidev returned non-JSON", {
        level: "error",
        extra: { status: res.status, body: text.slice(0, 500) },
      });
      console.error("[save-idea] backend returned non-JSON:", text.slice(0, 200));
      return NextResponse.json(
        { error: text || "Backend returned invalid response" },
        { status: res.status || 502 }
      );
    }

    if (!res.ok) {
      Sentry.captureMessage(`save-idea: minidev rejected (${res.status})`, {
        level: "error",
        extra: { status: res.status, response: data },
      });
      console.error("[save-idea] minidev rejected idea:", data);
      return NextResponse.json(data, { status: res.status });
    }

    // Persist the ideaId so we can poll build status later (minidev returns ideaId OR projectId)
    const resolvedIdeaId = data.ideaId || data.projectId;
    if (resolvedIdeaId && body.tokenAddress) {
      console.log("[save-idea] saving ideaId to DB:", resolvedIdeaId, "for token:", body.tokenAddress);
      try {
        // Ownership check: only update tokens deployed by the authenticated wallet
        const updateFields: Record<string, unknown> = {
          minidevIdeaId: resolvedIdeaId,
        };

        // For "Describe your idea" (immediateGeneration), set build status to 'building'
        // so the coin page knows to show preview status and poll for completion
        if (body.immediateGeneration) {
          updateFields.minidevBuildStatus = "building";
        }

        await db.update(deployedTokens)
          .set(updateFields)
          .where(
            and(
              eq(deployedTokens.tokenAddress, (body.tokenAddress as string).toLowerCase()),
              eq(deployedTokens.deployerAddress, verifiedUser.walletAddress),
            )
          );
        console.log("[save-idea] ideaId saved successfully", body.immediateGeneration ? "(immediateGeneration: building)" : "");
      } catch (dbErr) {
        Sentry.captureException(dbErr, {
          tags: { route: "save-idea", phase: "db-update-ideaId" },
          extra: { ideaId: resolvedIdeaId, tokenAddress: body.tokenAddress },
        });
        console.error("[save-idea] failed to save minidevIdeaId to DB:", dbErr);
      }

      // Wire the new chat-style build experience: insert a tokenApps row
      // with buildExperienceEnabled=true. Idempotent via the
      // minidev_project_id UNIQUE index (re-runs of save-idea for the same
      // ideaId silently no-op). Failures here log+continue — the legacy
      // deployedTokens.minidevIdeaId path stays valid for the coin page,
      // and the user just doesn't see the Continue Building button until
      // we backfill. Only inserts for immediateGeneration (the
      // describe-your-idea flow) — launchpad-volume ideas stay legacy
      // until they generate.
      if (body.immediateGeneration && body.tokenAddress) {
        try {
          const lowerAddress = (body.tokenAddress as string).toLowerCase();
          const lowerWallet = verifiedUser.walletAddress.toLowerCase();

          const [creator] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.walletAddress, lowerWallet))
            .limit(1);

          if (!creator) {
            console.warn(
              "[save-idea] no users row for wallet — skipping tokenApps insert",
              lowerWallet,
            );
          } else {
            const placeholderUrl = `${BASE_URL}/app/${resolvedIdeaId}`;
            await db
              .insert(tokenApps)
              .values({
                id: randomUUID(),
                tokenAddress: lowerAddress,
                addedByUserId: creator.id,
                source: "minidev",
                name: (body.tokenName as string) || "App",
                description: (body.description as string) || null,
                imageUrl: (body.imageUrl as string) || null,
                // url is NOT NULL in schema; webhook overwrites on first
                // preview_ready callback.
                url: placeholderUrl,
                minidevProjectId: resolvedIdeaId,
                minidevBuildStatus: "building",
                isPrimary: false,
                sortOrder: 0,
                buildExperienceEnabled: true,
              })
              .onConflictDoNothing({ target: tokenApps.minidevProjectId });
            console.log(
              "[save-idea] tokenApps row created (build experience enabled)",
              resolvedIdeaId,
            );
          }
        } catch (appErr) {
          // Don't fail save-idea — the legacy flow still works without
          // a tokenApps row. The Continue Building button just won't appear
          // for this app, and we'll see this in Sentry.
          Sentry.captureException(appErr, {
            tags: { route: "save-idea", phase: "tokenApps-insert" },
            extra: { ideaId: resolvedIdeaId, tokenAddress: body.tokenAddress },
          });
          console.error(
            "[save-idea] tokenApps insert failed (non-fatal):",
            appErr,
          );
        }
      }
    } else {
      Sentry.captureMessage("save-idea: no ideaId/projectId in minidev response", {
        level: "warning",
        extra: { response: data },
      });
      console.warn("[save-idea] no ideaId/projectId in response:", data);
    }

    return NextResponse.json(data);
  } catch (error) {
    Sentry.captureException(error, {
      tags: { route: "save-idea", phase: "unhandled" },
    });
    console.error("Failed to save idea:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save idea" },
      { status: 500 }
    );
  }
}
