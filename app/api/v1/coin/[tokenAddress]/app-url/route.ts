import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { sql, eq } from "drizzle-orm";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";
import { isSafeHttpUrl } from "@/lib/validation/appUrl";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY;

type Params = Promise<{ tokenAddress: string }>;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "") ?? "";

  // Determine auth mode: DEPLOY_API_KEY (server-to-server) or Privy JWT (frontend)
  const isApiKeyAuth = !!DEPLOY_API_KEY && timingSafeCompare(token, DEPLOY_API_KEY);
  let verifiedWallet: string | null = null;

  if (!isApiKeyAuth) {
    const privyUser = await verifyPrivyToken(authHeader);
    if (!privyUser || !privyUser.walletAddress) {
      return NextResponse.json(
        { error: "Unauthorized", message: "Invalid or missing credentials." },
        { status: 401 },
      );
    }
    verifiedWallet = privyUser.walletAddress.toLowerCase();
  }

  let body: { appUrl?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const { appUrl } = body;

  if (!appUrl || typeof appUrl !== "string" || !appUrl.trim()) {
    return NextResponse.json(
      { error: "Invalid request", message: "appUrl is required." },
      { status: 400 },
    );
  }

  // Scheme allow-list: http(s) only. `new URL()` alone accepts javascript:/data:/
  // vbscript:, and this value is later rendered as an <iframe src> on the coin page
  // — so a bad scheme would be stored content-injection against every viewer.
  if (!isSafeHttpUrl(appUrl.trim())) {
    return NextResponse.json(
      { error: "Invalid request", message: "appUrl must be an http(s) URL." },
      { status: 400 },
    );
  }

  // Fetch the token record
  const tokens = await db
    .select()
    .from(deployedTokens)
    .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${tokenAddress})`)
    .limit(1);

  if (tokens.length === 0) {
    return NextResponse.json(
      { error: "Not found", message: "Token not found." },
      { status: 404 },
    );
  }

  const dbToken = tokens[0];

  // For Privy JWT auth, verify the connected wallet matches the token's creator
  if (!isApiKeyAuth) {
    const creatorWallet = dbToken.tokenAdmin?.toLowerCase();
    if (!creatorWallet || verifiedWallet !== creatorWallet) {
      return NextResponse.json(
        {
          error: "Forbidden",
          message: "Only the token creator can set the app URL.",
        },
        { status: 403 },
      );
    }
  }

  await db
    .update(deployedTokens)
    .set({ appUrl: appUrl.trim() })
    .where(eq(deployedTokens.id, dbToken.id));

  return NextResponse.json({ success: true });
}
