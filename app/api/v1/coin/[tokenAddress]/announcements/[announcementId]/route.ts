import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens, tokenAnnouncements } from "@/db/schema";
import { sql, eq } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

type Params = Promise<{ tokenAddress: string; announcementId: string }>;

export async function DELETE(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress, announcementId } = await params;

  const privyUser = await verifyPrivyToken(request.headers.get("authorization"));
  if (!privyUser?.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const callerWallet = privyUser.walletAddress.toLowerCase();

  const tokenRows = await db
    .select({
      deployerAddress: deployedTokens.deployerAddress,
      tokenAdmin: deployedTokens.tokenAdmin,
    })
    .from(deployedTokens)
    .where(sql`LOWER(${deployedTokens.tokenAddress}) = ${tokenAddress.toLowerCase()}`)
    .limit(1);

  if (tokenRows.length === 0) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  const { deployerAddress, tokenAdmin } = tokenRows[0];
  const isAdmin =
    callerWallet === deployerAddress?.toLowerCase() ||
    callerWallet === tokenAdmin?.toLowerCase();

  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows = await db
    .select({ id: tokenAnnouncements.id })
    .from(tokenAnnouncements)
    .where(eq(tokenAnnouncements.id, announcementId))
    .limit(1);

  if (rows.length === 0) {
    return NextResponse.json({ error: "Announcement not found" }, { status: 404 });
  }

  await db
    .delete(tokenAnnouncements)
    .where(eq(tokenAnnouncements.id, announcementId));

  return NextResponse.json({ success: true });
}
