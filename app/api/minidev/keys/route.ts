import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL!;
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY!;

/**
 * POST /api/minidev/keys
 * Create a Minidev API key for the authenticated Privy user.
 * walletAddress is sourced exclusively from the Privy JWT — never from the client body.
 */
export async function POST(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(
    request.headers.get("authorization"),
  );
  if (!verifiedUser?.walletAddress) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let name: string | undefined;
  try {
    const body = await request.json();
    name = typeof body.name === "string" ? body.name : undefined;
  } catch {
    // name is optional — missing/invalid body is fine
  }

  const res = await fetch(`${MINIDEV_API_URL}/api/internal/keys`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-api-key": MINIDEV_API_KEY,
    },
    body: JSON.stringify({ walletAddress: verifiedUser.walletAddress, name }),
  });

  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}

/**
 * GET /api/minidev/keys
 * List Minidev API key metadata for the authenticated Privy user.
 */
export async function GET(request: NextRequest) {
  const verifiedUser = await verifyPrivyToken(
    request.headers.get("authorization"),
  );
  if (!verifiedUser?.walletAddress) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const upstream = new URL(`${MINIDEV_API_URL}/api/internal/keys`);
  upstream.searchParams.set("walletAddress", verifiedUser.walletAddress);

  const res = await fetch(upstream.toString(), {
    headers: { "x-internal-api-key": MINIDEV_API_KEY },
  });

  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
