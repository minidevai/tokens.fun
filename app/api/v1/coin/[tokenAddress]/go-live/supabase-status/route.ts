import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || "";

type Params = Promise<{ tokenAddress: string }>;

/**
 * GET /api/v1/coin/[tokenAddress]/go-live/supabase-status
 * Check if the user already has a Supabase connection in the minidev backend.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Params },
) {
  const { tokenAddress } = await params;

  const authHeader = request.headers.get("authorization");
  const privyUser = await verifyPrivyToken(authHeader);
  if (!privyUser || !privyUser.walletAddress) {
    return NextResponse.json({ connected: false }, { status: 200 });
  }

  try {
    const userId = `wallet_${privyUser.walletAddress.toLowerCase()}`;
    console.log(`[supabase-status] Checking for userId=${userId} at ${MINIDEV_API_URL}`);
    const res = await fetch(
      `${MINIDEV_API_URL}/api/internal/supabase-status?userId=${encodeURIComponent(userId)}`,
      {
        headers: {
          "x-internal-api-key": MINIDEV_API_KEY,
        },
      },
    );

    if (!res.ok) {
      return NextResponse.json({ connected: false });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ connected: false });
  }
}
