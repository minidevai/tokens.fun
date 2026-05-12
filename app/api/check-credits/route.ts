import { NextRequest, NextResponse } from "next/server";
import { EarnKit } from "earnkit-sdk";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";

const DEPLOY_API_KEY = process.env.DEPLOY_API_KEY || "";

let _earnKit: EarnKit | null | undefined;
function getEarnKit(): EarnKit | null {
  if (_earnKit !== undefined) return _earnKit;
  const agentId = process.env.NEXT_PUBLIC_EARNKIT_AGENT_ID;
  const apiKey = process.env.NEXT_PUBLIC_EARNKIT_API_KEY;
  if (!agentId || !apiKey) { _earnKit = null; return null; }
  _earnKit = new EarnKit({ agentId, apiKey });
  return _earnKit;
}

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const bearer = authHeader?.replace("Bearer ", "");
  if (!bearer || !DEPLOY_API_KEY || !timingSafeCompare(bearer, DEPLOY_API_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const walletAddress = request.nextUrl.searchParams.get("walletAddress");
  if (!walletAddress) {
    return NextResponse.json({ error: "walletAddress is required" }, { status: 400 });
  }

  const requiredCredits = parseInt(process.env.IDEA_GENERATION_CREDIT_COST || "10", 10);

  // Credits disabled — pass everything through
  if (process.env.NEXT_PUBLIC_CREDS_OFF === "true") {
    return NextResponse.json({ hasCredits: true, currentCredits: -1, requiredCredits });
  }

  const earnKit = getEarnKit();
  if (!earnKit) {
    // EarnKit not configured — fail open (same behaviour as minidev-backend)
    return NextResponse.json({ hasCredits: true, currentCredits: -1, requiredCredits });
  }

  try {
    const balance = await earnKit.getBalance({ walletAddress });
    const currentCredits = parseInt(balance.credits, 10);
    return NextResponse.json({
      hasCredits: currentCredits >= requiredCredits,
      currentCredits,
      requiredCredits,
    });
  } catch (err) {
    console.error("[check-credits] EarnKit error:", err);
    // Fail open — don't block if EarnKit is unreachable
    return NextResponse.json({ hasCredits: true, currentCredits: -1, requiredCredits });
  }
}
