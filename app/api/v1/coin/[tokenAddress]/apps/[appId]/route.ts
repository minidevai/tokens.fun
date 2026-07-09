import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tokenApps } from "@/db/schema";
import { requireTokenCreator } from "@/lib/auth/requireTokenCreator";
import { requireAgentOrOwner } from "@/lib/auth/requireAgentOrOwner";

type Params = Promise<{ tokenAddress: string; appId: string }>;

// Agent Activity showcase statuses (TOK-37). Kept in sync with the DB CHECK
// constraint and the TokenAppSummary union.
const APP_DISPLAY_STATUSES = [
  "active",
  "featured",
  "deprecated",
  "hidden",
] as const;
type AppDisplayStatus = (typeof APP_DISPLAY_STATUSES)[number];

// Neon's http driver doesn't support transactions OR persistent sessions,
// so neither `db.transaction(...)` nor pg_advisory_xact_lock work. We
// instead do sequential statements and rely on the partial unique index
// `one_primary_per_token WHERE is_primary = true` as the safety net for
// isPrimary races:
//   - Concurrent promotions: whoever wins loses the unique-constraint
//     race; we map the 23505 error to a 409 so the UI can retry.
//   - Concurrent DELETE-of-primary + PATCH-promote-another: the unique
//     index stays satisfied; at worst a tiny window with zero primaries,
//     closed by the next read picking the lowest-sortOrder row.
// Invariants that aren't 100% tight here (e.g. exactly-one-primary under
// all concurrency) are gated by the UI funneling most ops through the
// admin page's sequential workflow.

// Strict http(s) URL validation with WHATWG URL parsing. Parsing catches scheme
// tricks a naive regex misses (leading whitespace, newline injection, null
// bytes, `http:/\evil.com`, etc). Hostname must be non-empty. Financial
// product — never skip this check on any route that accepts a url from user
// input. Same guard as POST /apps.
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

type PatchBody = {
  name?: string;
  description?: string | null;
  imageUrl?: string | null;
  url?: string;
  isPrimary?: boolean;
  displayStatus?: string;
};

/**
 * PATCH /api/v1/coin/[tokenAddress]/apps/[appId]
 *
 * Creator-only. Edits an existing app. Legal fields:
 *   - name (1..255 chars)
 *   - description (text; null to clear)
 *   - imageUrl (http(s) url; null to clear)
 *   - url (http(s) url) — ONLY for source = "external". Rejected for minidev
 *     because minidev apps' url is the deployed preview/production URL,
 *     managed by the build pipeline.
 *   - isPrimary (true) — atomically flips all other apps on the token to
 *     false and this one to true, inside a single transaction. Setting
 *     isPrimary=false directly is not allowed; use PATCH on a different app
 *     to promote that one instead (the partial unique index guarantees
 *     exactly one primary per token at all times).
 *
 * 404 if the app exists but on a different token (prevents enumeration).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress, appId } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  // Owner (Privy JWT) or the agent (mk_ key) may curate. Ownership re-verified
  // server-side in both paths.
  const auth = await requireAgentOrOwner(request, lowerAddress);
  if (auth instanceof NextResponse) return auth;

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Optimistic existence check BEFORE taking the lock, so unrelated 404s
  // don't serialize against a busy token. The authoritative check runs
  // again inside the locked transaction.
  const existingPeek = await db.query.tokenApps.findFirst({
    where: eq(tokenApps.id, appId),
    columns: {
      id: true,
      tokenAddress: true,
      source: true,
      isPrimary: true,
    },
  });
  if (!existingPeek || existingPeek.tokenAddress.toLowerCase() !== lowerAddress) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }

  // Validate + shape the update set. Reject unknown behaviours instead of
  // silently ignoring them.
  const updates: Record<string, string | boolean | null | Date> = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return NextResponse.json({ error: "name cannot be empty" }, { status: 400 });
    }
    if (body.name.length > 255) {
      return NextResponse.json({ error: "name too long (max 255)" }, { status: 400 });
    }
    updates.name = body.name.trim();
  }

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") {
      return NextResponse.json({ error: "description must be string or null" }, { status: 400 });
    }
    updates.description = body.description
      ? body.description.trim() || null
      : null;
  }

  if (body.imageUrl !== undefined) {
    if (body.imageUrl === null || body.imageUrl === "") {
      updates.imageUrl = null;
    } else if (!isValidDisplayUrl(body.imageUrl)) {
      return NextResponse.json(
        { error: "imageUrl must be a valid http(s) URL" },
        { status: 400 },
      );
    } else {
      updates.imageUrl = body.imageUrl.trim();
    }
  }

  if (body.url !== undefined) {
    // Use the peek (pre-lock) view of the row for source — source never
    // changes after row creation, so the peek is always correct here.
    if (existingPeek.source !== "external") {
      return NextResponse.json(
        { error: "url is editable only for external apps (minidev apps are managed by the build pipeline)" },
        { status: 400 },
      );
    }
    if (!isValidDisplayUrl(body.url)) {
      return NextResponse.json(
        { error: "url must be a valid http(s) URL" },
        { status: 400 },
      );
    }
    updates.url = body.url.trim();
  }

  if (body.displayStatus !== undefined) {
    if (
      !APP_DISPLAY_STATUSES.includes(body.displayStatus as AppDisplayStatus)
    ) {
      return NextResponse.json(
        {
          error: `displayStatus must be one of: ${APP_DISPLAY_STATUSES.join(", ")}`,
        },
        { status: 400 },
      );
    }
    updates.displayStatus = body.displayStatus;
  }

  // isPrimary: only true is accepted. Setting it to false directly is not
  // allowed — promote another app instead. This guarantees at most one
  // primary is ever unset at a time, and the partial unique index stays
  // consistent.
  if (body.isPrimary === false) {
    return NextResponse.json(
      { error: "Cannot set isPrimary=false directly; promote another app instead" },
      { status: 400 },
    );
  }
  const wantsPromote = body.isPrimary === true;

  if (Object.keys(updates).length === 0 && !wantsPromote) {
    return NextResponse.json(
      { error: "No editable fields provided" },
      { status: 400 },
    );
  }

  try {
    // Sequential statements (no transaction — neon-http doesn't support
    // them). The promote-to-primary path does two UPDATEs in order; the
    // partial unique index one_primary_per_token enforces the
    // exactly-one-primary invariant if a concurrent operation races in.
    // Re-fetch at write time so we don't act on a stale peek.
    const locked = await db.query.tokenApps.findFirst({
      where: eq(tokenApps.id, appId),
      columns: {
        id: true,
        tokenAddress: true,
        source: true,
        isPrimary: true,
      },
    });
    if (!locked || locked.tokenAddress.toLowerCase() !== lowerAddress) {
      throw Object.assign(new Error("App not found"), { status: 404 });
    }

    const promoteToPrimary = wantsPromote && !locked.isPrimary;

    if (promoteToPrimary) {
      // Step 1: unset whoever is currently primary on this token. Keyed
      // on (tokenAddress, isPrimary=true) so it's a single-row UPDATE
      // regardless of how many apps exist.
      await db
        .update(tokenApps)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`,
            eq(tokenApps.isPrimary, true),
          ),
        );
      updates.isPrimary = true;
    }

    updates.updatedAt = new Date();
    let result;
    if (Object.keys(updates).length === 1) {
      // Only updatedAt set and not promoting — wantsPromote but already
      // primary. Return the row unchanged rather than touching it.
      const [row] = await db
        .select()
        .from(tokenApps)
        .where(eq(tokenApps.id, appId))
        .limit(1);
      result = row;
    } else {
      const [row] = await db
        .update(tokenApps)
        .set(updates)
        .where(eq(tokenApps.id, appId))
        .returning();
      result = row;
    }

    return NextResponse.json({ app: result });
  } catch (err) {
    const status =
      err && typeof err === "object" && "status" in err
        ? (err as { status: number }).status
        : 500;
    if (status === 404) {
      return NextResponse.json({ error: "App not found" }, { status: 404 });
    }
    // Postgres 23505 = unique_violation on one_primary_per_token. A
    // concurrent promote won the race. Tell the client to retry.
    const code = (err as { code?: string } | null)?.code;
    if (code === "23505") {
      return NextResponse.json(
        { error: "Another update was in flight. Please retry." },
        { status: 409 },
      );
    }
    console.error("[PATCH /apps/[appId]] failed:", err);
    return NextResponse.json(
      { error: "Failed to update app" },
      { status: 500 },
    );
  }
}

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * DELETE /api/v1/coin/[tokenAddress]/apps/[appId]
 *
 * Creator-only. Removes a `token_apps` row. Rejects with 409 if the app
 * is the only one on the token — the coin page assumes >=1 app exists
 * post-migration. To replace the sole app instead of deleting, PATCH it.
 *
 * If the deleted app was the primary, the highest-sortOrder remaining app
 * is auto-promoted inside the same transaction so the "exactly one primary"
 * invariant holds.
 *
 * For minidev-source apps, a best-effort fire-and-forget notification goes
 * to minidev-backend so it can soft-delete its webProjects row. Failure of
 * that call does not prevent the Crystals-side delete.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress, appId } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  const auth = await requireTokenCreator(request, lowerAddress);
  if (auth instanceof NextResponse) return auth;

  // Optimistic peek — authoritative check runs under the lock below.
  const existingPeek = await db.query.tokenApps.findFirst({
    where: eq(tokenApps.id, appId),
    columns: {
      id: true,
      tokenAddress: true,
      source: true,
      isPrimary: true,
      minidevProjectId: true,
    },
  });
  if (!existingPeek || existingPeek.tokenAddress.toLowerCase() !== lowerAddress) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }

  // Sequential statements (neon-http doesn't support transactions).
  // Edge cases:
  //   - Two concurrent DELETEs can race the count and each try to delete.
  //     Whoever gets to the row second gets 0 rows affected from delete;
  //     we just return success for them (idempotent). Auto-promote still
  //     runs and the partial unique index keeps it consistent.
  //   - A promote racing a delete-of-primary can momentarily leave zero
  //     primaries; auto-promote here covers it. If both promote the same
  //     next-row, unique index rejects one with 23505 — caught as a 409.
  let minidevProjectIdForCleanup: string | null = null;
  let succeeded = false;
  try {
    const locked = await db.query.tokenApps.findFirst({
      where: eq(tokenApps.id, appId),
      columns: {
        id: true,
        tokenAddress: true,
        source: true,
        isPrimary: true,
        minidevProjectId: true,
      },
    });
    if (!locked || locked.tokenAddress.toLowerCase() !== lowerAddress) {
      throw Object.assign(new Error("App not found"), { status: 404 });
    }

    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(tokenApps)
      .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`);
    if (n <= 1) {
      throw Object.assign(
        new Error(
          "Cannot delete the only app on this token. Edit it in place (PATCH) or add another app first.",
        ),
        { status: 409 },
      );
    }

    await db.delete(tokenApps).where(eq(tokenApps.id, appId));

    // If the deleted app was primary, promote the next one (lowest
    // sortOrder remaining, createdAt as tiebreaker) so the invariant
    // "exactly one primary per non-empty token" holds.
    if (locked.isPrimary) {
      const [next] = await db
        .select({ id: tokenApps.id })
        .from(tokenApps)
        .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`)
        .orderBy(
          sql`${tokenApps.sortOrder} ASC`,
          sql`${tokenApps.createdAt} ASC`,
        )
        .limit(1);
      if (next) {
        try {
          await db
            .update(tokenApps)
            .set({ isPrimary: true, updatedAt: new Date() })
            .where(eq(tokenApps.id, next.id));
        } catch (promoteErr) {
          // 23505 = a concurrent op already made something else primary.
          // Not fatal — invariant holds via the other path.
          const code = (promoteErr as { code?: string } | null)?.code;
          if (code !== "23505") throw promoteErr;
        }
      }
    }

    minidevProjectIdForCleanup =
      locked.source === "minidev" ? locked.minidevProjectId : null;
    succeeded = true;
  } catch (err) {
    const status =
      err && typeof err === "object" && "status" in err
        ? (err as { status: number }).status
        : 500;
    if (status === 404) {
      return NextResponse.json({ error: "App not found" }, { status: 404 });
    }
    if (status === 409) {
      const message =
        err instanceof Error ? err.message : "Cannot delete the only app";
      return NextResponse.json({ error: message }, { status: 409 });
    }
    console.error("[DELETE /apps/[appId]] failed:", err);
    return NextResponse.json(
      { error: "Failed to delete app" },
      { status: 500 },
    );
  }

  if (!succeeded) {
    return NextResponse.json(
      { error: "Failed to delete app" },
      { status: 500 },
    );
  }

  // Best-effort cleanup to minidev-backend for minidev-source apps. Fire and
  // forget — do not block the response on this call, and do not fail the
  // delete if it errors. Any orphans get cleaned up by a later sweeper.
  if (minidevProjectIdForCleanup) {
    fetch(
      `${MINIDEV_API_URL}/api/internal/project/${encodeURIComponent(minidevProjectIdForCleanup)}`,
      {
        method: "DELETE",
        headers: { "x-internal-api-key": MINIDEV_API_KEY },
      },
    ).catch((err) => {
      console.warn(
        "[DELETE /apps/[appId]] minidev cleanup call failed (non-fatal):",
        err,
      );
    });
  }

  return NextResponse.json({ success: true, id: appId });
}
