import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

/**
 * POST /api/v1/auth/supabase/save
 *
 * Persists a Supabase OAuth connection on the minidev-backend side, keyed
 * on the caller's verified Privy wallet. Used by the AppKeysSidePanel
 * after `POST /api/auth/supabase/callback` returns the exchanged tokens.
 *
 * Without this proxy, the panel-side OAuth flow exchanges tokens client-
 * side but never persists, so `supabase-status` keeps returning
 * `connected:false` and the next Save & Redeploy fails to auto-provision.
 *
 * Body: { accessToken, refreshToken, expiresIn, organization?: { id, name } }
 */
export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser?.walletAddress) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    accessToken?: string;
    refreshToken?: string;
    expiresIn?: number;
    organization?: { id?: string | null; name?: string | null } | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { accessToken, refreshToken, expiresIn, organization } = body;
  if (
    !accessToken ||
    !refreshToken ||
    typeof expiresIn !== "number"
  ) {
    return NextResponse.json(
      {
        error:
          "Missing required fields: accessToken, refreshToken, expiresIn",
      },
      { status: 400 },
    );
  }

  try {
    const res = await fetch(
      `${MINIDEV_API_URL}/api/internal/save-supabase-connection`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-api-key": MINIDEV_API_KEY,
        },
        body: JSON.stringify({
          userId: `wallet_${privyUser.walletAddress.toLowerCase()}`,
          accessToken,
          refreshToken,
          expiresIn,
          organizationId: organization?.id ?? undefined,
          organizationName: organization?.name ?? undefined,
        }),
      },
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to persist Supabase connection",
      },
      { status: 502 },
    );
  }
}
