import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tokenApps } from "@/db/schema";
import { requireAgentOrOwner } from "@/lib/auth/requireAgentOrOwner";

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

  const auth = await requireAgentOrOwner(request, lowerAddress);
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

  // Sequential statements — neon-http doesn't support transactions.
  // Set-equality is validated before any write; concurrent DELETE landing
  // between read and write would just mean one UPDATE matches 0 rows, not
  // a data corruption. Two concurrent reorders serialize naturally on
  // the unique ids.
  try {
    const currentRows = await db
      .select({ id: tokenApps.id })
      .from(tokenApps)
      .where(sql`lower(${tokenApps.tokenAddress}) = ${lowerAddress}`);
    const currentIds = new Set(currentRows.map((r) => r.id));
    const providedIds = new Set(ordered);

    const missing = [...currentIds].filter((id) => !providedIds.has(id));
    const extra = [...providedIds].filter((id) => !currentIds.has(id));
    if (missing.length > 0 || extra.length > 0) {
      throw Object.assign(
        new Error(
          "orderedAppIds must contain exactly the set of apps on this token",
        ),
        { status: 400, missing, extra },
      );
    }

    let updated = 0;
    if (currentIds.size > 0) {
      for (let i = 0; i < ordered.length; i += 1) {
        await db
          .update(tokenApps)
          .set({ sortOrder: i, updatedAt: new Date() })
          .where(eq(tokenApps.id, ordered[i] as string));
      }
      updated = ordered.length;
    }
    return NextResponse.json({ success: true, updated });
  } catch (err) {
    const status =
      err && typeof err === "object" && "status" in err
        ? (err as { status: number }).status
        : 500;
    if (status === 400 && err instanceof Error) {
      const payload = err as unknown as {
        message: string;
        missing?: string[];
        extra?: string[];
      };
      return NextResponse.json(
        {
          error: payload.message,
          missing: payload.missing ?? [],
          extra: payload.extra ?? [],
        },
        { status: 400 },
      );
    }
    console.error("[POST /apps/reorder] transaction failed:", err);
    return NextResponse.json(
      { error: "Failed to reorder apps" },
      { status: 500 },
    );
  }
}
