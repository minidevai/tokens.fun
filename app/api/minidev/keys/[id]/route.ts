import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

const MINIDEV_API_URL =
  process.env.MINIDEV_INTERNAL_API_URL!;
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY!;

/**
 * DELETE /api/minidev/keys/:id
 * Revoke a Minidev API key. Ownership is verified server-side in minidev
 * by matching wallet_address — passing the ID alone is not sufficient.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const verifiedUser = await verifyPrivyToken(
    request.headers.get("authorization"),
  );
  if (!verifiedUser?.walletAddress) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const res = await fetch(
    `${MINIDEV_API_URL}/api/internal/keys/${id}`,
    {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify({ walletAddress: verifiedUser.walletAddress }),
    },
  );

  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
