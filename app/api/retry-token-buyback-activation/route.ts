import { NextRequest, NextResponse } from "next/server";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

/**
 * POST /api/retry-token-buyback-activation
 *
 * Manual retry trigger for a buyback config stuck in PROVISIONING. Hit by the
 * "Retry activation" button on the admin page. Earnkit re-runs Phase 2 using
 * the pendingTokenAddress + swap venue config it already has on file.
 *
 * Body: { configId }
 */

const EARNKIT_INTERNAL_URL = process.env.EARNKIT_INTERNAL_URL;
const EARNKIT_INTERNAL_SECRET = process.env.EARNKIT_INTERNAL_SECRET;

export async function POST(request: NextRequest) {
  if (!EARNKIT_INTERNAL_URL || !EARNKIT_INTERNAL_SECRET) {
    return NextResponse.json(
      { error: "Buyback activation is not configured" },
      { status: 503 },
    );
  }

  const user = await verifyPrivyToken(request.headers.get("authorization"));
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { configId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.configId || typeof body.configId !== "string") {
    return NextResponse.json({ error: "configId is required" }, { status: 400 });
  }

  try {
    const upstream = await fetch(
      `${EARNKIT_INTERNAL_URL.replace(/\/$/, "")}/api/internal/retry-token-buyback-activation`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": EARNKIT_INTERNAL_SECRET,
        },
        body: JSON.stringify({ configId: body.configId }),
      },
    );
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return NextResponse.json(
        { error: payload?.error ?? "Earnkit retry failed", upstreamStatus: upstream.status },
        { status: 502 },
      );
    }
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Earnkit unreachable" },
      { status: 502 },
    );
  }
}
