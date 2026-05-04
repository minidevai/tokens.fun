import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

type Params = Promise<{ tokenAddress: string }>;

/**
 * POST /api/v1/coin/[tokenAddress]/go-live
 * Submits the Go Live setup data to minidev on behalf of the token creator.
 * Proxies to minidev's /api/internal/submit-setup-proxy endpoint.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;

  // Authenticate via Privy JWT
  const authHeader = request.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser || !privyUser.walletAddress) {
    return NextResponse.json(
      { error: "Unauthorized", message: "Invalid or missing credentials." },
      { status: 401 },
    );
  }

  let body: {
    projectId: string;
    privyAppId: string;
    privyAppSecret: string;
    walletAddress?: string;
    supabaseAccessToken: string;
    supabaseRefreshToken: string;
    supabaseExpiresIn: number;
    supabaseOrganizationId?: string;
    supabaseOrganizationName?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 },
    );
  }

  const {
    projectId,
    privyAppId,
    privyAppSecret,
    supabaseAccessToken,
    supabaseRefreshToken,
    supabaseExpiresIn,
    supabaseOrganizationId,
    supabaseOrganizationName,
  } = body;

  if (
    !projectId ||
    !privyAppId ||
    !privyAppSecret ||
    !supabaseAccessToken ||
    !supabaseRefreshToken ||
    !supabaseExpiresIn
  ) {
    return NextResponse.json(
      {
        error:
          "Missing required fields: projectId, privyAppId, privyAppSecret, supabaseAccessToken, supabaseRefreshToken, supabaseExpiresIn",
      },
      { status: 400 },
    );
  }

  const userId = `wallet_${privyUser.walletAddress!.toLowerCase()}`;
  console.log(`[go-live] token=${tokenAddress} project=${projectId} userId=${userId}`);
  console.log(`[go-live] privyAppId=${privyAppId.slice(0, 10)}... secret=${privyAppSecret ? "SET" : "MISSING"}`);
  console.log(`[go-live] supabase: token=${supabaseAccessToken ? "SET" : "MISSING"} org=${supabaseOrganizationId || "none"}`);
  console.log(`[go-live] calling ${MINIDEV_API_URL}/api/internal/submit-setup-proxy`);

  const res = await fetch(
    `${MINIDEV_API_URL}/api/internal/submit-setup-proxy`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({
        projectId,
        privyAppId,
        privyAppSecret,
        walletAddress: body.walletAddress || privyUser.walletAddress,
        supabaseAccessToken,
        supabaseRefreshToken,
        supabaseExpiresIn,
        supabaseOrganizationId,
        supabaseOrganizationName,
      }),
    },
  );

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    console.error(`[go-live] FAILED ${res.status}:`, data);
    return NextResponse.json(data, { status: res.status });
  }

  console.log(`[go-live] SUCCESS for project ${projectId}:`, data);

  return NextResponse.json(data);
}
