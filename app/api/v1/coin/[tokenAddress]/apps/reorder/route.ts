import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tokenApps } from "@/db/schema";
import { requireTokenCreator } from "@/lib/auth/requireTokenCreator";

type Params = Promise<{ tokenAddress: string }>;

/**
 * POST /api/v1/coin/[tokenAddress]/apps/reorder
 *
 * Creator-only. Body: `{ orderedAppIds: string[] }`.
 *
 * Server validates set equality: the provided array must contain every
 * `token_apps.id` for this token, exactly once. A mismatch returns 400 with
 * a diff so the client can surface a useful error. Updates `sort_order` in
 * a single transaction (0..N matching array index).
 *
 * Does NOT touch `is_primary`. The coin page display order is
 * `(is_primary DESC, sort_order ASC, created_at ASC)` — so the primary app
 * always sits at position 0 regardless of where it appears in
 * `orderedAppIds`. To move a different app to position 0, PATCH it to
 * `isPrimary: true`, not reorder.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;
  const lowerAddress = tokenAddress.toLowerCase();

  const auth = await requireTokenCreator(request, lowerAddress);
  if (auth instanceof NextResponse) return auth;

  let body: { orderedAppIds?: unknown };
  try {
    body = (await request.json()) as { orderedAppIds?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.orderedAppIds)) {
    return NextResponse.json(
      { error: "orderedAppIds must be an array of app IDs" },
      { status: 400 },
    );
  }
  const ordered = body.orderedAppIds;
  if (!ordered.every((x) => typeof x === "string" && x.length > 0)) {
    return NextResponse.json(
      { error: "orderedAppIds entries must be non-empty strings" },
      { status: 400 },
    );
  }
  // Duplicate detection before any DB round-trip. A duplicated id in the
  // input set would also fail set-equality below, but reporting it
  // specifically is more actionable for a client.
  if (new Set(ordered).size !== ordered.length) {
    return NextResponse.json(
      { error: "orderedAppIds contains duplicates" },
      { status: 400 },
    );
  }

  // Load the current app set and validate equality.
  const currentRows = await db
    .select({ id: tokenApps.id })
    .from(tokenApps)
    .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`);
  const currentIds = new Set(currentRows.map((r) => r.id));
  const providedIds = new Set(ordered);

  const missing = [...currentIds].filter((id) => !providedIds.has(id));
  const extra = [...providedIds].filter((id) => !currentIds.has(id));
  if (missing.length > 0 || extra.length > 0) {
    return NextResponse.json(
      {
        error:
          "orderedAppIds must contain exactly the set of apps on this token",
        missing,
        extra,
      },
      { status: 400 },
    );
  }

  if (currentIds.size === 0) {
    // Nothing to do; return success.
    return NextResponse.json({ success: true, updated: 0 });
  }

  try {
    await db.transaction(async (tx) => {
      for (let i = 0; i < ordered.length; i += 1) {
        await tx
          .update(tokenApps)
          .set({ sortOrder: i, updatedAt: new Date() })
          .where(eq(tokenApps.id, ordered[i] as string));
      }
    });
  } catch (err) {
    console.error("[POST /apps/reorder] transaction failed:", err);
    return NextResponse.json(
      { error: "Failed to reorder apps" },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true, updated: ordered.length });
}
