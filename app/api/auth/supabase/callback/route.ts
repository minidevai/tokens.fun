import { NextRequest, NextResponse } from "next/server";
import {
  exchangeCodeForTokens,
  getOrganizations,
} from "@/lib/supabaseOAuth";

/**
 * GET /api/auth/supabase/callback
 * OAuth redirect URI — Supabase redirects here after user authorises.
 * Returns an HTML page that reads sessionStorage.supabase_return_url and redirects
 * back to the app with supabase_code + supabase_state as query params.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  if (error) {
    const html = `<!DOCTYPE html><html><head><title>Supabase OAuth</title>
<script>
  const returnUrl = localStorage.getItem('supabase_return_url') || '/';
  localStorage.removeItem('supabase_return_url');
  const url = new URL(returnUrl, window.location.origin);
  url.searchParams.set('supabase_error', ${JSON.stringify(errorDescription || error)});
  window.location.href = url.toString();
</script></head><body><p>Redirecting...</p></body></html>`;
    return new NextResponse(html, { headers: { "Content-Type": "text/html" } });
  }

  if (code && state) {
    const html = `<!DOCTYPE html><html><head><title>Supabase OAuth</title>
<script>
  const returnUrl = localStorage.getItem('supabase_return_url') || '/';
  localStorage.removeItem('supabase_return_url');
  const url = new URL(returnUrl, window.location.origin);
  url.searchParams.set('supabase_code', ${JSON.stringify(code)});
  url.searchParams.set('supabase_state', ${JSON.stringify(state)});
  window.location.href = url.toString();
</script></head><body><p>Completing Supabase connection...</p></body></html>`;
    return new NextResponse(html, { headers: { "Content-Type": "text/html" } });
  }

  return new NextResponse("Invalid OAuth callback", { status: 400 });
}

/**
 * POST /api/auth/supabase/callback
 * Exchanges the OAuth code for access tokens.
 * Returns { success, accessToken, refreshToken, expiresIn, organization } to the client.
 * Tokens are NOT stored server-side — the client holds them until form submission.
 */
export async function POST(request: NextRequest) {
  let body: { code: string; state: string; codeVerifier: string };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { code, state, codeVerifier } = body;

  if (!code || !state || !codeVerifier) {
    return NextResponse.json(
      { error: "Missing required parameters: code, state, codeVerifier" },
      { status: 400 },
    );
  }

  // Validate state age (max 10 minutes)
  try {
    const stateData = JSON.parse(Buffer.from(state, "base64url").toString());
    if (Date.now() - stateData.timestamp > 10 * 60 * 1000) {
      return NextResponse.json(
        { error: "State parameter expired. Please try again." },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid state parameter" },
      { status: 400 },
    );
  }

  const tokens = await exchangeCodeForTokens(code, codeVerifier);

  if (!tokens) {
    return NextResponse.json(
      { error: "Failed to exchange authorization code for tokens" },
      { status: 400 },
    );
  }

  const organizations = await getOrganizations(tokens.accessToken);
  const defaultOrg = organizations?.[0] ?? null;

  return NextResponse.json({
    success: true,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresIn: tokens.expiresIn,
    organization: defaultOrg
      ? { id: defaultOrg.id, name: defaultOrg.name }
      : null,
  });
}
