import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens, tokenApps, users, type TokenApp } from "@/db/schema";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { requireTokenCreator } from "@/lib/auth/requireTokenCreator";

type Params = Promise<{ tokenAddress: string }>;

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

// Strict http(s) URL validation with WHATWG URL parsing. Parsing catches scheme
// tricks that a naive regex misses (leading whitespace, newline injection, null
// bytes, `http:/\evil.com`, etc). Hostname must be non-empty. Financial product —
// never skip this check on any route that accepts a url from user input.
function isValidDisplayUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  const trimmed = u.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

function normalizeDisplayUrl(u: string): string {
  return u.trim();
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

  // Explicit column set — the public endpoint MUST NOT leak internal
  // fields like minidev_project_id (used as the webhook join key) or
  // minidev_setup_url (contains SDK setup instructions meant only for the
  // creator). Consumers that need those (admin mutations, go-live flow)
  // go through authenticated server routes that read the row directly.
  const apps = await db
    .select({
      id: tokenApps.id,
      tokenAddress: tokenApps.tokenAddress,
      source: tokenApps.source,
      name: tokenApps.name,
      description: tokenApps.description,
      imageUrl: tokenApps.imageUrl,
      url: tokenApps.url,
      minidevBuildStatus: tokenApps.minidevBuildStatus,
      minidevPreviewUrl: tokenApps.minidevPreviewUrl,
      customSlug: tokenApps.customSlug,
      isLive: tokenApps.isLive,
      isPrimary: tokenApps.isPrimary,
      sortOrder: tokenApps.sortOrder,
      createdAt: tokenApps.createdAt,
      updatedAt: tokenApps.updatedAt,
    })
    .from(tokenApps)
    .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`)
    .orderBy(
      sql`${tokenApps.isPrimary} DESC`,
      sql`${tokenApps.sortOrder} ASC`,
      sql`${tokenApps.createdAt} ASC`,
    );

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

  // Look up the user row for the authenticated wallet so we can set
  // addedByUserId. Placeholder-on-demand: requireTokenCreator has already
  // verified this wallet owns the token, but a users row might not exist
  // yet if the caller has never deployed via Crystals (MINI's tokenAdmin
  // is a good example — seeded directly, no users row). Mirror what
  // /api/v1/tokens/import does: insert a stub keyed by wallet so the
  // token_apps FK can resolve.
  // Canonicalize to lowercase so the lookup matches and we never store a
  // mixed-case (checksummed) wallet, which would spawn a duplicate user row.
  const walletLower = auth.walletAddress.toLowerCase();
  let user = await db.query.users.findFirst({
    where: sql`lower(wallet_address) = ${walletLower}`,
    columns: { id: true },
  });
  if (!user) {
    const [created] = await db
      .insert(users)
      .values({
        id: `wallet_${walletLower}`,
        walletAddress: walletLower,
        displayName: `${walletLower.slice(0, 8)}...`,
      })
      .returning({ id: users.id });
    user = created;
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

    // Neon's http driver does not support transactions, so the classic
    // "BEGIN; count; insert; COMMIT" is not available. Instead we compute
    // isPrimary from a live count and rely on the partial unique index
    // (one_primary_per_token WHERE is_primary = true) to catch the
    // two-concurrent-first-inserts race at the DB level — then retry once
    // with isPrimary=false.
    const id = randomUUID();
    const doInsert = async (claimPrimary: boolean) => {
      const count =
        (
          await db
            .select({ n: sql<number>`count(*)::int` })
            .from(tokenApps)
            .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`)
        )[0]?.n ?? 0;
      const [row] = await db
        .insert(tokenApps)
        .values({
          id,
          tokenAddress: token.tokenAddress,
          addedByUserId: user.id,
          source: "external",
          name: body.name.trim(),
          description: body.description?.trim() || null,
          imageUrl: body.imageUrl ? normalizeDisplayUrl(body.imageUrl) : null,
          url: normalizeDisplayUrl(body.url),
          isPrimary: claimPrimary && count === 0,
          sortOrder: count,
        })
        .returning();
      return row;
    };
    let inserted;
    try {
      inserted = await doInsert(true);
    } catch (err) {
      // Postgres unique_violation on the partial unique index means
      // another first-app insert landed between our count and our
      // insert. Retry immediately as a secondary (isPrimary=false).
      const code = (err as { code?: string } | null)?.code;
      if (code === "23505") {
        inserted = await doInsert(false);
      } else {
        throw err;
      }
    }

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

  // CALL MINIDEV FIRST, INSERT SECOND.
  // Rationale: if we insert the placeholder and then minidev fails, we either
  // leave a ghost row (delete fails) or delete after minidev already accepted
  // (orphan build). Calling minidev first means a fetch failure leaves no
  // Crystals state to clean up, and a minidev success guarantees we always
  // insert the row with the projectId already linked. No split failure modes.
  const appId = randomUUID();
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
        crystalsAppId: appId,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ideaId?: string;
      projectId?: string;
      jobId?: string;
      error?: string;
      message?: string;
    };

    if (!res.ok) {
      // No Crystals state to clean up — we haven't inserted yet.
      return NextResponse.json(
        {
          error: data.error ?? "minidev generation failed",
          message: data.message ?? `minidev returned ${res.status}`,
        },
        { status: res.status === 429 ? 429 : 502 },
      );
    }

    // minidev-backend has historically returned both `ideaId` and `projectId`
    // depending on code path. save-idea handles both; match that here so the
    // webhook (which keys updates by minidev_project_id) can always find
    // this row. Without this fallback, a response carrying only `ideaId`
    // would leave minidev_project_id null and the build would stay
    // `building` forever.
    minidevProjectId = data.projectId ?? data.ideaId;
    minidevJobId = data.jobId;
  } catch (err) {
    console.error("[POST /apps minidev] fetch to minidev-backend failed:", err);
    return NextResponse.json(
      { error: "Failed to reach minidev-backend" },
      { status: 502 },
    );
  }

  // minidev accepted — now insert the token_apps row. From this point forward,
  // if the DB insert fails the minidev build is orphaned. The ghost-build
  // sweeper cron (separate script) handles cleanup by timing out stale
  // `building` rows after 10 minutes, but minidev-side orphans rely on its
  // own cleanup. If the DB insert fails, log loudly so operators notice; the
  // webhook callback will also 404 gracefully on the unmatched projectId.
  let placeholder: TokenApp;
  // Same neon-http-safe pattern as the external branch: compute from a
  // fresh count, retry once if the partial unique index fires because
  // another first-app insert landed between our count and our insert.
  const doMinidevInsert = async (claimPrimary: boolean) => {
    const count =
      (
        await db
          .select({ n: sql<number>`count(*)::int` })
          .from(tokenApps)
          .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`)
      )[0]?.n ?? 0;
    const [row] = await db
      .insert(tokenApps)
      .values({
        id: appId,
        tokenAddress: token.tokenAddress,
        addedByUserId: user.id,
        source: "minidev",
        name: body.name.trim(),
        description: null,
        imageUrl: token.imageUrl,
        url: "", // set by webhook when preview is ready
        minidevProjectId: minidevProjectId ?? null,
        minidevBuildStatus: "building",
        isPrimary: claimPrimary && count === 0,
        sortOrder: count,
      })
      .returning();
    return row;
  };
  try {
    try {
      placeholder = await doMinidevInsert(true);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "23505") {
        placeholder = await doMinidevInsert(false);
      } else {
        throw err;
      }
    }
  } catch (dbErr) {
    console.error(
      "[POST /apps minidev] CRITICAL: minidev accepted but DB insert failed — orphan build will result",
      { minidevProjectId, appId, err: dbErr },
    );
    return NextResponse.json(
      {
        error: "Internal state error",
        message:
          "Your request was accepted but we failed to record it. Support has been notified. The build may still complete; check back shortly.",
        projectId: minidevProjectId,
      },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      app: placeholder,
      projectId: minidevProjectId,
      jobId: minidevJobId,
    },
    { status: 202 },
  );
}

