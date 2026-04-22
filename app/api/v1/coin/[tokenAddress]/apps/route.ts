import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { sql, eq } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, tokenApps, type TokenApp } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { requireTokenCreator } from "@/lib/auth/requireTokenCreator";

type Params = Promise<{ tokenAddress: string }>;

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

// Only http(s) URLs accepted. This blocks javascript:, data:, file:, vbscript:,
// and every other scheme. Prevents XSS when the coin page renders an
// <a href={app.url}> Open CTA for the gallery cards. Financial product — never
// skip this check on any route that accepts a url from user input.
const URL_SCHEME_RE = /^https?:\/\//i;
function isValidDisplayUrl(u: unknown): u is string {
  return typeof u === "string" && URL_SCHEME_RE.test(u) && u.length <= 2048;
}

/**
 * GET /api/v1/coin/[tokenAddress]/apps
 *
 * Public endpoint, auth-optional. Returns every app linked to the given token,
 * ordered for display: primary first, then by sortOrder, then createdAt.
 *
 * Authenticated requests also get `viewerIsCreator: true` when the signed-in
 * wallet matches the token's originalAdmin (fallback tokenAdmin). Client uses
 * this flag to render creator-only affordances without a second round-trip.
 * All mutations still go through requireTokenCreator on the server — this
 * field is a UI hint only.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  const token = await db.query.deployedTokens.findFirst({
    where: sql`lower(${deployedTokens.tokenAddress}) = ${lowerAddress}`,
    columns: { tokenAddress: true, originalAdmin: true, tokenAdmin: true },
  });
  if (!token) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  const apps: TokenApp[] = await db.query.tokenApps.findMany({
    where: sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`,
    orderBy: (t, { desc, asc }) => [desc(t.isPrimary), asc(t.sortOrder), asc(t.createdAt)],
  });

  // Best-effort creator check. Unauthenticated or invalid-JWT requests get
  // viewerIsCreator: false without erroring — public pages must still render
  // for anonymous viewers.
  let viewerIsCreator = false;
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    try {
      const privyUser = await verifyPrivyToken(authHeader);
      const userWallet = privyUser?.walletAddress;
      const expectedAdmin = (token.originalAdmin ?? token.tokenAdmin)?.toLowerCase();
      viewerIsCreator = Boolean(
        userWallet && expectedAdmin && userWallet === expectedAdmin,
      );
    } catch {
      // Invalid JWT → treat as anonymous; do not 401 a public GET.
      viewerIsCreator = false;
    }
  }

  return NextResponse.json({ apps, viewerIsCreator });
}

type ExternalBody = {
  type: "external";
  name: string;
  url: string;
  imageUrl?: string;
  description?: string;
};

type MinidevBody = {
  type: "minidev";
  name: string;
  prompt: string;
};

/**
 * POST /api/v1/coin/[tokenAddress]/apps
 *
 * Creator-only (Privy JWT → wallet must match token's originalAdmin).
 *
 * Two shapes:
 *   external: { type: "external", name, url, imageUrl?, description? }
 *   minidev : { type: "minidev",  name, prompt }
 *
 * External: inserts row directly, 201 with the row.
 * Minidev:  inserts placeholder row (status=building), calls minidev-backend
 *           /api/internal/idea with immediateGeneration=true and the existing
 *           tokenAddress (so it skips deployment). Returns 202 with the row,
 *           projectId, and jobId. The modal polls the status endpoint until
 *           preview_ready.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  const auth = await requireTokenCreator(request, lowerAddress);
  if (auth instanceof NextResponse) return auth;

  let body: ExternalBody | MinidevBody;
  try {
    body = (await request.json()) as ExternalBody | MinidevBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body || (body.type !== "external" && body.type !== "minidev")) {
    return NextResponse.json(
      { error: "Body must include type: 'external' | 'minidev'" },
      { status: 400 },
    );
  }
  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }
  if (body.name.length > 255) {
    return NextResponse.json({ error: "name too long (max 255)" }, { status: 400 });
  }

  // Does a token_apps row exist yet for this token? If not, the new row is
  // automatically primary (first app added becomes primary by default).
  const existingCount = (
    await db
      .select({ n: sql<number>`count(*)::int` })
      .from(tokenApps)
      .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`)
  )[0]?.n ?? 0;
  const isPrimary = existingCount === 0;

  // Fetch token metadata once — needed for minidev variant and for the
  // addedByUserId lookup (we key the insert on the authenticated user).
  const token = await db.query.deployedTokens.findFirst({
    where: sql`lower(${deployedTokens.tokenAddress}) = ${lowerAddress}`,
    columns: {
      tokenAddress: true,
      name: true,
      symbol: true,
      imageUrl: true,
      description: true,
      userId: true,
    },
  });
  if (!token) {
    // requireTokenCreator already verified this, but belt-and-suspenders.
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  // Look up the user row for the authenticated wallet so we can set addedByUserId.
  const user = await db.query.users.findFirst({
    where: sql`lower(wallet_address) = ${auth.walletAddress}`,
    columns: { id: true },
  });
  if (!user) {
    return NextResponse.json(
      { error: "User not found for wallet (missing Privy-linked user row)" },
      { status: 404 },
    );
  }

  if (body.type === "external") {
    if (!isValidDisplayUrl(body.url)) {
      return NextResponse.json(
        { error: "url must be a valid http(s) URL" },
        { status: 400 },
      );
    }
    if (body.imageUrl !== undefined && body.imageUrl !== null && body.imageUrl !== "") {
      if (!isValidDisplayUrl(body.imageUrl)) {
        return NextResponse.json(
          { error: "imageUrl must be a valid http(s) URL" },
          { status: 400 },
        );
      }
    }

    const id = randomUUID();
    const [inserted] = await db
      .insert(tokenApps)
      .values({
        id,
        tokenAddress: token.tokenAddress,
        addedByUserId: user.id,
        source: "external",
        name: body.name.trim(),
        description: body.description?.trim() || null,
        imageUrl: body.imageUrl?.trim() || null,
        url: body.url,
        isPrimary,
        sortOrder: existingCount,
      })
      .returning();

    return NextResponse.json({ app: inserted }, { status: 201 });
  }

  // ---------- minidev branch ----------

  if (typeof body.prompt !== "string" || body.prompt.trim().length === 0) {
    return NextResponse.json(
      { error: "prompt is required for minidev builds" },
      { status: 400 },
    );
  }
  if (body.prompt.length > 10_000) {
    return NextResponse.json({ error: "prompt too long (max 10k chars)" }, { status: 400 });
  }

  // Insert a placeholder row first so the client gets an appId to poll against
  // immediately. url starts empty; the internal callback handler will populate
  // it with the preview URL when generation completes.
  const appId = randomUUID();
  const [placeholder] = await db
    .insert(tokenApps)
    .values({
      id: appId,
      tokenAddress: token.tokenAddress,
      addedByUserId: user.id,
      source: "minidev",
      name: body.name.trim(),
      description: null,
      imageUrl: token.imageUrl,
      url: "", // will be set by internal callback
      minidevBuildStatus: "building",
      isPrimary,
      sortOrder: existingCount,
    })
    .returning();

  // Kick off generation on minidev-backend. The existing idea.ts endpoint
  // already supports skipping deployment when tokenAddress is provided
  // (src/api/internal/idea.ts line 120).
  let minidevProjectId: string | undefined;
  let minidevJobId: string | undefined;
  try {
    const res = await fetch(`${MINIDEV_API_URL}/api/internal/idea`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({
        tokenAddress: token.tokenAddress,
        tokenName: token.name,
        tokenSymbol: token.symbol,
        description: token.description ?? body.name,
        appPrompt: body.prompt,
        template: "minidev-web-boilerplate",
        audience: "general",
        creatorWallet: auth.walletAddress,
        creatorEmail: "", // not required when immediateGeneration=true
        immediateGeneration: true,
        // Pass the Crystals-side appId so the callback can find this placeholder row.
        // minidev stores this as webProjects.id via existing logic.
        crystalsAppId: appId,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      projectId?: string;
      jobId?: string;
      error?: string;
      message?: string;
    };

    if (!res.ok) {
      // Roll back the placeholder row so we don't leave a ghost.
      await db.delete(tokenApps).where(eq(tokenApps.id, appId));
      return NextResponse.json(
        {
          error: data.error ?? "minidev generation failed",
          message: data.message ?? `minidev returned ${res.status}`,
        },
        { status: res.status === 429 ? 429 : 502 },
      );
    }

    minidevProjectId = data.projectId;
    minidevJobId = data.jobId;

    // Link the minidev projectId back to the token_apps row so the callback
    // handler can key updates by it.
    if (minidevProjectId) {
      await db
        .update(tokenApps)
        .set({ minidevProjectId, updatedAt: new Date() })
        .where(eq(tokenApps.id, appId));
    }
  } catch (err) {
    console.error("[POST /apps minidev] fetch to minidev-backend failed:", err);
    await db.delete(tokenApps).where(eq(tokenApps.id, appId));
    return NextResponse.json(
      { error: "Failed to reach minidev-backend" },
      { status: 502 },
    );
  }

  return NextResponse.json(
    {
      app: { ...placeholder, minidevProjectId: minidevProjectId ?? null },
      projectId: minidevProjectId,
      jobId: minidevJobId,
    },
    { status: 202 },
  );
}

