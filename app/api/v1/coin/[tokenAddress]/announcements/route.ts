import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, tokenAnnouncements } from "@/db/schema";
import { sql, eq, desc } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { randomUUID } from "crypto";

type Params = Promise<{ tokenAddress: string }>;

// Only Twitter/X tweet URLs are accepted.
function detectPlatform(url: string): "twitter" | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const path = new URL(url).pathname;
    if ((host === "twitter.com" || host === "x.com") && /^\/[^/]+\/status\/\d+/.test(path)) {
      return "twitter";
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveToken(tokenAddress: string) {
  const rows = await db
    .select({
      tokenAddress: deployedTokens.tokenAddress,
      deployerAddress: deployedTokens.deployerAddress,
      tokenAdmin: deployedTokens.tokenAdmin,
    })
    .from(deployedTokens)
    .where(sql`LOWER(${deployedTokens.tokenAddress}) = ${tokenAddress.toLowerCase()}`)
    .limit(1);
  return rows[0] ?? null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;
  const rows = await db
    .select()
    .from(tokenAnnouncements)
    .where(
      sql`LOWER(${tokenAnnouncements.tokenAddress}) = ${tokenAddress.toLowerCase()}`,
    )
    .orderBy(desc(tokenAnnouncements.createdAt));

  return NextResponse.json({ success: true, data: rows });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;

  const privyUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!privyUser?.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const callerWallet = privyUser.walletAddress.toLowerCase();

  const token = await resolveToken(tokenAddress);
  if (!token) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  const isAdmin =
    callerWallet === token.deployerAddress?.toLowerCase() ||
    callerWallet === token.tokenAdmin?.toLowerCase();

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Forbidden", message: "Only the token deployer or admin can manage announcements." },
      { status: 403 },
    );
  }

  let body: { url?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const url = body.url?.trim();
  if (!url) {
    return NextResponse.json({ error: "url is required" }, { status: 400 });
  }

  const platform = detectPlatform(url);
  if (!platform) {
    return NextResponse.json(
      { error: "Only Twitter/X tweet URLs are accepted (twitter.com or x.com/status/…)." },
      { status: 422 },
    );
  }

  const existing = await db
    .select({ id: tokenAnnouncements.id })
    .from(tokenAnnouncements)
    .where(
      sql`LOWER(${tokenAnnouncements.tokenAddress}) = ${tokenAddress.toLowerCase()} AND ${tokenAnnouncements.url} = ${url}`,
    )
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: "This post has already been added." }, { status: 409 });
  }

  const countRows = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(tokenAnnouncements)
    .where(sql`LOWER(${tokenAnnouncements.tokenAddress}) = ${tokenAddress.toLowerCase()}`);

  const count = Number(countRows[0]?.count ?? 0);
  if (count >= 20) {
    return NextResponse.json(
      { error: "Maximum of 20 announcements allowed." },
      { status: 422 },
    );
  }

  const id = randomUUID();
  await db.insert(tokenAnnouncements).values({
    id,
    tokenAddress: token.tokenAddress,
    url,
    platform,
    addedByWallet: callerWallet,
    sortOrder: count,
  });

  const rows = await db
    .select()
    .from(tokenAnnouncements)
    .where(eq(tokenAnnouncements.id, id))
    .limit(1);

  return NextResponse.json({ success: true, data: rows[0] }, { status: 201 });
}
