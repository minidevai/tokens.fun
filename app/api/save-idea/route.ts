import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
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
