import { NextRequest, NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentUpdates } from "@/db/schema";
import { requireAgentOrOwner } from "@/lib/auth/requireAgentOrOwner";

export const dynamic = "force-dynamic";

type Params = Promise<{ tokenAddress: string }>;

const AUDIENCES = new Set(["traders", "human", "x"]);
const KINDS = new Set(["update", "dividend", "ship", "alert"]);

/**
 * POST /api/v1/coin/[tokenAddress]/agent/update — the agent posts a grounded NARRATIVE investor update.
 * Auth: the agent's own key (or the token owner), scoped to this coin. Prose only — numbers live in
 * agent_metrics, so nothing here can fabricate a metric. `refTxHash` optionally grounds it to a real tx.
 */
export async function POST(request: NextRequest, { params }: { params: Params }) {
  const { tokenAddress } = await params;
  const lower = tokenAddress.toLowerCase();

  const auth = await requireAgentOrOwner(request, lower);
  if (auth instanceof NextResponse) return auth;

  let body: { body?: string; audience?: string; kind?: string; refTxHash?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!text || text.length > 2000) {
    return NextResponse.json({ error: "body is required (1–2000 chars)" }, { status: 400 });
  }
  // audience is the PRIVACY boundary (a 'human' update must never leak to the public feed). Fail CLOSED:
  // an explicitly-provided-but-invalid audience is rejected, not silently downgraded to public 'traders'.
  // Only an absent audience defaults to 'traders'.
  if (body.audience !== undefined && !AUDIENCES.has(body.audience)) {
    return NextResponse.json({ error: "invalid audience (traders|human|x)" }, { status: 400 });
  }
  const audience = body.audience ?? "traders";
  if (body.kind !== undefined && !KINDS.has(body.kind)) {
    return NextResponse.json({ error: "invalid kind (update|dividend|ship|alert)" }, { status: 400 });
  }
  const kind = body.kind ?? "update";
  const refTxHash = typeof body.refTxHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(body.refTxHash) ? body.refTxHash : null;

  try {
    const [row] = await db
      .insert(agentUpdates)
      .values({ id: crypto.randomUUID(), tokenAddress: lower, audience, kind, body: text, refTxHash })
      .returning({ id: agentUpdates.id, createdAt: agentUpdates.createdAt });
    return NextResponse.json({ success: true, id: row.id, createdAt: row.createdAt });
  } catch (err) {
    console.error("[agent/update] insert failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Failed to store update" }, { status: 500 });
  }
}

/**
 * GET /api/v1/coin/[tokenAddress]/agent/update?limit=20 — recent updates for the coin's public feed.
 * Public read; only the 'traders'/'x' audiences are exposed here (the 'human' tier stays private).
 */
export async function GET(request: NextRequest, { params }: { params: Params }) {
  const { tokenAddress } = await params;
  const lower = tokenAddress.toLowerCase();
  const limit = Math.min(Math.max(parseInt(request.nextUrl.searchParams.get("limit") || "20", 10) || 20, 1), 50);

  try {
    const rows = await db
      .select({ id: agentUpdates.id, kind: agentUpdates.kind, body: agentUpdates.body, refTxHash: agentUpdates.refTxHash, createdAt: agentUpdates.createdAt })
      .from(agentUpdates)
      // tokenAddress is stored normalized to lowercase on write, so compare the column directly (no
      // lower() wrapper) — that lets the (token_address, created_at) index serve this feed read.
      .where(sql`${agentUpdates.tokenAddress} = ${lower} and ${agentUpdates.audience} in ('traders','x')`)
      .orderBy(desc(agentUpdates.createdAt))
      .limit(limit);
    return NextResponse.json({ success: true, updates: rows });
  } catch (err) {
    console.error("[agent/update] read failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ success: true, updates: [] });
  }
}
