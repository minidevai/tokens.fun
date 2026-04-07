import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import {
  getSupabaseOAuthConfig,
  generateAuthorizationUrl,
} from "@/lib/supabaseOAuth";

/**
 * GET /api/auth/supabase
 * Initiates the Supabase OAuth PKCE flow.
 * Returns { authorizationUrl, codeVerifier, state } to the client.
 */
export async function GET(_request: NextRequest) {
  const config = getSupabaseOAuthConfig();

  if (!config.enabled) {
    return NextResponse.json(
      { error: "Supabase integration is not enabled" },
      { status: 400 },
    );
  }

  if (!config.clientId || !config.clientSecret) {
    return NextResponse.json(
      { error: "Supabase OAuth is not configured" },
      { status: 500 },
    );
  }

  const state = Buffer.from(
    JSON.stringify({
      timestamp: Date.now(),
      nonce: crypto.randomUUID(),
    }),
  ).toString("base64url");

  const { url, codeVerifier } = generateAuthorizationUrl(state);

  return NextResponse.json({ authorizationUrl: url, codeVerifier, state });
}
