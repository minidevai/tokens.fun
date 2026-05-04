/**
 * Supabase OAuth utility functions for tokens.fun Go Live flow.
 * Handles PKCE OAuth flow — no DB storage (tokens are returned to client, submitted with form).
 */

import crypto from "crypto";

const SUPABASE_OAUTH_BASE = "https://api.supabase.com/v1/oauth";
const SUPABASE_API_BASE = "https://api.supabase.com/v1";

export function getSupabaseOAuthConfig() {
  return {
    clientId: process.env.SUPABASE_OAUTH_CLIENT_ID || "",
    clientSecret: process.env.SUPABASE_OAUTH_CLIENT_SECRET || "",
    redirectUri:
      process.env.SUPABASE_OAUTH_REDIRECT_URI ||
      "https://tokens.fun/api/auth/supabase/callback",
    enabled: process.env.ENABLE_SUPABASE_INTEGRATION === "true",
  };
}

function generateCodeVerifier(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function generateAuthorizationUrl(state: string): {
  url: string;
  codeVerifier: string;
} {
  const config = getSupabaseOAuthConfig();
  const codeVerifier = generateCodeVerifier();

  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  return {
    url: `${SUPABASE_OAUTH_BASE}/authorize?${params.toString()}`,
    codeVerifier,
  };
}

export async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
} | null> {
  const config = getSupabaseOAuthConfig();

  try {
    const response = await fetch(`${SUPABASE_OAUTH_BASE}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: config.redirectUri,
        code_verifier: codeVerifier,
      }),
    });

    if (!response.ok) {
      console.error(
        "[supabaseOAuth] token exchange failed:",
        await response.text(),
      );
      return null;
    }

    const data = await response.json();
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
  } catch (err) {
    console.error("[supabaseOAuth] token exchange error:", err);
    return null;
  }
}

export async function getOrganizations(
  accessToken: string,
): Promise<Array<{ id: string; name: string; slug: string }> | null> {
  try {
    const response = await fetch(`${SUPABASE_API_BASE}/organizations`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      console.error(
        "[supabaseOAuth] get organizations failed:",
        await response.text(),
      );
      return null;
    }

    return await response.json();
  } catch (err) {
    console.error("[supabaseOAuth] get organizations error:", err);
    return null;
  }
}
