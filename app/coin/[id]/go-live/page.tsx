"use client";

export const dynamic = "force-dynamic";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import Link from "next/link";
import { IoArrowBack } from "react-icons/io5";
import { FaCheckCircle, FaCircleNotch } from "react-icons/fa";

type ParamsPromise = Promise<{ id: string }>;

interface SupabaseConnection {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  organization: { id: string; name: string } | null;
}

interface SupabaseHealth {
  authValid: boolean;
  quotaUsed: number | null;
  quotaLimit: number | null;
  quotaExceeded: boolean;
  plan: 'free' | 'pro' | 'team' | 'enterprise' | 'unknown';
  unreachable: boolean;
}

function GoLiveForm({
  contractAddress,
  minidevIdeaId,
  tokenAdmin,
}: {
  contractAddress: string;
  minidevIdeaId: string;
  tokenAdmin: string | null;
}) {
  const router = useRouter();
  const { getAccessToken, connectWallet } = usePrivy();
  const { wallets } = useWallets();
  // Prefer the wallet matching tokenAdmin, then any external wallet
  const matchingWallet = tokenAdmin
    ? wallets.find((w) => w.address.toLowerCase() === tokenAdmin.toLowerCase())
    : null;
  const externalWallet =
    matchingWallet || wallets.find((w) => w.walletClientType !== "privy");
  const isCorrectWallet =
    !tokenAdmin ||
    !externalWallet ||
    externalWallet.address.toLowerCase() === tokenAdmin.toLowerCase();

  const PRIVY_KEY = `go_live_privy_${contractAddress}`;
  const PRIVY_SECRET_KEY = `go_live_privy_secret_${contractAddress}`;
  const SUPABASE_KEY = `go_live_supabase_${contractAddress}`;
  const CV_KEY = `go_live_supabase_cv_${contractAddress}`;
  const DEPLOYING_KEY = `go_live_deploying_${contractAddress}`;

  const [privyAppId, setPrivyAppId] = useState("");
  const [privyAppSecret, setPrivyAppSecret] = useState("");
  const [supabase, setSupabase] = useState<SupabaseConnection | null>(null);
  const [supabaseConnecting, setSupabaseConnecting] = useState(false);
  const [supabaseHealth, setSupabaseHealth] = useState<SupabaseHealth | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Restore all form state from localStorage (survives OAuth redirect + reload)
  useEffect(() => {
    const savedId = localStorage.getItem(PRIVY_KEY);
    if (savedId) setPrivyAppId(savedId);
    const savedSecret = localStorage.getItem(PRIVY_SECRET_KEY);
    if (savedSecret) setPrivyAppSecret(savedSecret);
    const savedSupabase = localStorage.getItem(SUPABASE_KEY);
    if (savedSupabase) {
      try {
        setSupabase(JSON.parse(savedSupabase));
      } catch {
        /* ignore */
      }
    }
  }, [PRIVY_KEY, PRIVY_SECRET_KEY, SUPABASE_KEY]);

  // Persist form state to localStorage
  useEffect(() => {
    localStorage.setItem(PRIVY_KEY, privyAppId);
  }, [privyAppId, PRIVY_KEY]);
  useEffect(() => {
    localStorage.setItem(PRIVY_SECRET_KEY, privyAppSecret);
  }, [privyAppSecret, PRIVY_SECRET_KEY]);
  useEffect(() => {
    if (supabase) localStorage.setItem(SUPABASE_KEY, JSON.stringify(supabase));
  }, [supabase, SUPABASE_KEY]);

  // Also check backend DB for existing Supabase connection (if not already loaded from localStorage)
  useEffect(() => {
    if (supabase) return;
    if (!externalWallet) return;

    async function checkExistingSupabase() {
      try {
        const authToken = await getAccessToken();
        console.log(
          "[go-live] Checking supabase-status, wallet:",
          externalWallet?.address,
          "authToken:",
          authToken ? "SET" : "MISSING",
        );
        const res = await fetch(
          `/api/v1/coin/${contractAddress}/go-live/supabase-status`,
          {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          },
        );
        const data = await res.json();
        console.log("[go-live] supabase-status response:", res.status, data);
        if (res.ok && data.connected) {
          setSupabase({
            accessToken: "existing",
            refreshToken: "existing",
            expiresIn: 0,
            organization: data.organization
              ? { id: data.organization.id, name: data.organization.name }
              : null,
          });
          // Health probe runs on the backend against Supabase Management API.
          // Surfaces "your token expired" or "you've hit the free-tier project
          // cap" BEFORE the user clicks Go Live and gets a confusing failure
          // deep inside generation. Null when backend couldn't probe.
          if (data.health) setSupabaseHealth(data.health as SupabaseHealth);
        }
      } catch (err) {
        console.error("[go-live] supabase-status check failed:", err);
      }
    }
    checkExistingSupabase();
  }, [externalWallet, contractAddress, getAccessToken, supabase]);

  // Handle Supabase OAuth callback (code + state arrive as query params after redirect)
  const exchangeCode = useCallback(
    async (code: string, state: string) => {
      const codeVerifier = localStorage.getItem(CV_KEY);
      localStorage.removeItem(CV_KEY);

      if (!codeVerifier) {
        setError(
          "OAuth session expired. Please try connecting Supabase again.",
        );
        return;
      }

      setSupabaseConnecting(true);
      setError(null);

      try {
        const res = await fetch("/api/auth/supabase/callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, state, codeVerifier }),
        });

        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to connect Supabase.");
          return;
        }

        setSupabase({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          expiresIn: data.expiresIn,
          organization: data.organization,
        });

        // Clean up OAuth params from URL
        const url = new URL(window.location.href);
        url.searchParams.delete("supabase_code");
        url.searchParams.delete("supabase_state");
        window.history.replaceState({}, "", url.toString());
      } catch {
        setError("Failed to connect Supabase. Please try again.");
      } finally {
        setSupabaseConnecting(false);
      }
    },
    [CV_KEY],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("supabase_code");
    const state = params.get("supabase_state");
    if (code && state) exchangeCode(code, state);
  }, [exchangeCode]);

  async function connectSupabase() {
    setSupabaseConnecting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/supabase");
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to initiate Supabase connection.");
        setSupabaseConnecting(false);
        return;
      }

      localStorage.setItem(CV_KEY, data.codeVerifier);
      localStorage.setItem(
        "supabase_return_url",
        `/coin/${contractAddress}/go-live`,
      );
      window.location.href = data.authorizationUrl;
    } catch {
      setError("Failed to initiate Supabase connection.");
      setSupabaseConnecting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      !privyAppId.trim() ||
      !privyAppSecret.trim() ||
      !supabase ||
      !externalWallet
    )
      return;

    setSubmitting(true);
    setError(null);

    try {
      const authToken = await getAccessToken();
      const res = await fetch(`/api/v1/coin/${contractAddress}/go-live`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          projectId: minidevIdeaId,
          privyAppId: privyAppId.trim(),
          privyAppSecret: privyAppSecret.trim(),
          walletAddress: externalWallet.address,
          supabaseAccessToken: supabase.accessToken,
          supabaseRefreshToken: supabase.refreshToken,
          supabaseExpiresIn: supabase.expiresIn,
          supabaseOrganizationId: supabase.organization?.id,
          supabaseOrganizationName: supabase.organization?.name,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to submit. Please try again.");
        setSubmitting(false);
        return;
      }

      // Clean up sensitive data from localStorage
      localStorage.removeItem(PRIVY_KEY);
      localStorage.removeItem(PRIVY_SECRET_KEY);
      localStorage.removeItem(SUPABASE_KEY);
      localStorage.setItem(DEPLOYING_KEY, Date.now().toString());
      setSuccess(true);
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setSubmitting(false);
    }
  }

  // Block submission when we know the connect→provision step will fail:
  //   - authValid=false: stored token is expired/revoked, OAuth flow needs a re-do
  //   - quotaExceeded: free tier already at 2 projects, auto-provision will 402
  // unreachable=true means we couldn't probe — don't block (might be a flaky
  // Supabase API), but the soft-warn banner still shows.
  const supabaseHealthOk =
    !supabaseHealth ||
    (supabaseHealth.authValid && !supabaseHealth.quotaExceeded);

  const canSubmit =
    !!externalWallet &&
    isCorrectWallet &&
    privyAppId.trim().length > 0 &&
    privyAppSecret.trim().length > 0 &&
    !!supabase &&
    supabaseHealthOk &&
    !submitting;

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-6 max-w-sm mx-auto">
        <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mb-5">
          <FaCheckCircle className="w-8 h-8 text-green-500" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-2">
          You&apos;re all set!
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed mb-8">
          Your credentials have been saved. Your app is being configured and
          will deploy automatically.
        </p>
        <div className="inline-flex items-center gap-2 bg-secondary rounded-full px-4 py-2 mb-8">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-xs font-semibold text-foreground">
            Deploying in background…
          </span>
        </div>
        <button
          onClick={() => router.push(`/coin/${contractAddress}`)}
          className="text-sm text-muted-foreground hover:text-foreground underline transition-colors cursor-pointer"
        >
          Back to token page
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-sm w-full mx-auto">
      {/* Connected Wallet */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
          Connected Wallet <span className="text-red-400">*</span>
        </label>
        <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5">
          {externalWallet ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FaCheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />
                <span className="text-sm font-mono text-foreground">
                  {externalWallet.address.slice(0, 6)}…
                  {externalWallet.address.slice(-4)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => connectWallet()}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Switch
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => connectWallet()}
              className="w-full text-sm font-medium text-muted-foreground hover:text-foreground transition-colors text-left"
            >
              Connect a wallet →
            </button>
          )}
        </div>
        {externalWallet && !isCorrectWallet && (
          <p className="text-xs text-red-500 mt-1.5 px-1">
            Wrong wallet connected. Please connect the token deployer wallet (
            {tokenAdmin!.slice(0, 6)}…{tokenAdmin!.slice(-4)}) to continue.
          </p>
        )}
        {(!externalWallet || isCorrectWallet) && (
          <p className="text-xs text-muted-foreground mt-1.5 px-1">
            The wallet that receives your token revenue.
          </p>
        )}
      </div>

      {/* Privy App ID */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
          Privy App ID <span className="text-red-400">*</span>
        </label>
        <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5 focus-within:border-border-hover transition-colors">
          <input
            type="text"
            placeholder="clxxxxxxxxxxxxxxxxx"
            value={privyAppId}
            onChange={(e) => setPrivyAppId(e.target.value)}
            required
            className="w-full bg-transparent border-none focus:outline-none text-foreground placeholder-text-muted text-sm"
          />
        </div>
        <p className="text-xs text-muted-foreground mt-1.5 px-1">
          From your{" "}
          <a
            href="https://dashboard.privy.io"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-foreground"
          >
            Privy dashboard
          </a>
          . Used for wallet auth in your launchpad.
        </p>
      </div>

      {/* Privy App Secret */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
          Privy App Secret <span className="text-red-400">*</span>
        </label>
        <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5 focus-within:border-border-hover transition-colors">
          <input
            type="password"
            placeholder="privy_app_secret_..."
            value={privyAppSecret}
            onChange={(e) => setPrivyAppSecret(e.target.value)}
            required
            className="w-full bg-transparent border-none focus:outline-none text-foreground placeholder-text-muted text-sm"
          />
        </div>
        <p className="text-xs text-muted-foreground mt-1.5 px-1">
          From your Privy dashboard (Settings → API Keys). Required for
          server-side security.
        </p>
      </div>

      {/* Supabase */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
          Supabase <span className="text-red-400">*</span>
        </label>
        <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5">
          {supabase ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FaCheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />
                  <span className="text-sm font-medium text-foreground">
                    {supabase.organization?.name ?? "Connected"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSupabase(null)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Disconnect
                </button>
              </div>
              {/* Health banner — shows BEFORE user hits Go Live so they
                  fix the issue (quota / auth) without a deep failure. */}
              {supabaseHealth && !supabaseHealth.authValid && (
                <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2">
                  <p className="text-xs text-red-600 dark:text-red-400">
                    <strong>Your Supabase session expired.</strong>{" "}
                    <button
                      type="button"
                      onClick={connectSupabase}
                      className="underline font-medium hover:no-underline"
                    >
                      Reconnect
                    </button>{" "}
                    to continue.
                  </p>
                </div>
              )}
              {supabaseHealth?.authValid && supabaseHealth.quotaExceeded && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2">
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    <strong>
                      Supabase free tier limit reached ({supabaseHealth.quotaUsed}/
                      {supabaseHealth.quotaLimit} projects).
                    </strong>{" "}
                    Delete an unused project at{" "}
                    <a
                      href="https://supabase.com/dashboard/projects"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-medium hover:no-underline"
                    >
                      supabase.com/dashboard
                    </a>{" "}
                    or upgrade your plan before going live.
                  </p>
                </div>
              )}
              {supabaseHealth?.authValid &&
                !supabaseHealth.quotaExceeded &&
                supabaseHealth.unreachable && (
                  <div className="rounded-lg bg-muted/50 border border-border px-3 py-2">
                    <p className="text-xs text-muted-foreground">
                      Couldn't verify Supabase quota right now. You can still
                      proceed; if you're at the free-tier limit, deploy will
                      surface that error.
                    </p>
                  </div>
                )}
            </div>
          ) : (
            <button
              type="button"
              onClick={connectSupabase}
              disabled={supabaseConnecting}
              className="w-full flex items-center justify-center gap-2 text-sm font-medium text-foreground hover:text-muted-foreground disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {supabaseConnecting ? (
                <>
                  <FaCircleNotch className="w-4 h-4 animate-spin" />
                  Connecting…
                </>
              ) : (
                "Connect Supabase →"
              )}
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-1.5 px-1">
          Authorize Minidev to create a Supabase project for your launchpad.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-3">
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="w-full py-3.5 rounded-2xl bg-text text-bg text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
      >
        {submitting ? (
          <span className="flex items-center justify-center gap-2">
            <FaCircleNotch className="w-4 h-4 animate-spin" />
            Deploying…
          </span>
        ) : (
          "Launch My App"
        )}
      </button>
    </form>
  );
}

/**
 * Dynamic Go-Live form for "Describe your idea" tokens.
 * Fetches required keys from minidev, renders a form for each one,
 * then calls /api/idea-go-live to redeploy with the creator's keys.
 */
function IdeaGoLiveForm({
  contractAddress,
  minidevIdeaId,
  tokenAdmin,
}: {
  contractAddress: string;
  minidevIdeaId: string;
  tokenAdmin: string | null;
}) {
  const router = useRouter();
  const { getAccessToken, connectWallet } = usePrivy();
  const { wallets } = useWallets();
  const matchingWallet = tokenAdmin
    ? wallets.find((w) => w.address.toLowerCase() === tokenAdmin.toLowerCase())
    : null;
  const externalWallet =
    matchingWallet || wallets.find((w) => w.walletClientType !== "privy");
  const isCorrectWallet =
    !tokenAdmin ||
    !externalWallet ||
    externalWallet.address.toLowerCase() === tokenAdmin.toLowerCase();

  const [requiredKeys, setRequiredKeys] = useState<
    Array<{
      envVarName: string;
      displayName: string;
      description: string;
      isPublic: boolean;
      steps: string[];
    }>
  >([]);
  const [keyValues, setKeyValues] = useState<Record<string, string>>({});
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Supabase health is shown read-only on this form. For tokens-idea
  // projects, Supabase is auto-provisioned during generation (via the user's
  // pre-existing OAuth connection at the user level, not per-project). Here
  // we just surface the CURRENT health so the user can see if their token
  // expired or they're at the free-tier project cap before hitting Go Live.
  // The actual connect flow lives elsewhere (account settings); this form
  // only displays state + warns if state is bad.
  const [supabaseConnected, setSupabaseConnected] = useState<{
    organizationName: string | null;
  } | null>(null);
  const [supabaseHealth, setSupabaseHealth] = useState<{
    authValid: boolean;
    quotaUsed: number | null;
    quotaLimit: number | null;
    quotaExceeded: boolean;
    plan: 'free' | 'pro' | 'team' | 'enterprise' | 'unknown';
    unreachable: boolean;
  } | null>(null);
  // If the project is already live (creator already submitted keys, or arrived
  // at this URL after a successful Go Live), short-circuit the form and tell
  // them so. The check happens server-side too — the redeploy is gated on
  // project.isLive — but surfacing it here avoids the user retyping keys
  // they've already provided.
  const [alreadyLive, setAlreadyLive] = useState<{
    previewUrl?: string;
  } | null>(null);

  // Fetch required keys from minidev (auth required to get requiredKeys)
  useEffect(() => {
    (async () => {
      const authToken = await getAccessToken();
      return fetch(`/api/idea-status?projectId=${minidevIdeaId}`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
    })()
      .then((r) => r.json())
      .then((data) => {
        if (data.isLive === true || data.status === "live") {
          setAlreadyLive({ previewUrl: data.previewUrl });
          return;
        }
        const keys = data.requiredKeys || [];
        setRequiredKeys(keys);
        // Pre-fill empty values
        const initial: Record<string, string> = {};
        for (const k of keys) {
          initial[k.envVarName] = "";
        }
        setKeyValues(initial);
      })
      .catch(() => setError("Failed to load required keys"))
      .finally(() => setLoadingKeys(false));
  }, [minidevIdeaId]);

  // Probe Supabase health alongside the requiredKeys fetch. The same backend
  // endpoint that GoLiveForm uses — keeps both forms in sync. Failures here
  // are non-fatal (UI silently hides the banner); we don't want a flaky
  // Supabase API to block the user from going live.
  useEffect(() => {
    if (!externalWallet) return;
    (async () => {
      try {
        const authToken = await getAccessToken();
        const res = await fetch(
          `/api/v1/coin/${contractAddress}/go-live/supabase-status`,
          {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          },
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.connected) {
          setSupabaseConnected({
            organizationName: data.organization?.name ?? null,
          });
          if (data.health) {
            setSupabaseHealth(data.health);
          }
        }
      } catch (err) {
        console.error("[idea-go-live] supabase-status check failed:", err);
      }
    })();
  }, [externalWallet, contractAddress, getAccessToken]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!externalWallet || !isCorrectWallet) return;

    // Check all required keys are filled
    const missing = requiredKeys.filter(
      (k) => !keyValues[k.envVarName]?.trim(),
    );
    if (missing.length > 0) {
      setError(`Missing: ${missing.map((k) => k.displayName).join(", ")}`);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const authToken = await getAccessToken();
      const res = await fetch("/api/idea-go-live", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          projectId: minidevIdeaId,
          apiKeys: keyValues,
        }),
      });

      const data = await res.json();
      if (!res.ok && res.status !== 202) {
        setError(data.error || "Failed to go live. Please try again.");
        setSubmitting(false);
        return;
      }

      // Backend returned 202 { status: 'deploying' } — redeploy runs in background.
      // Poll status endpoint until isLive=true (or status=='live'), timeout at 5 min.
      const started = Date.now();
      const TIMEOUT_MS = 5 * 60 * 1000;
      const INTERVAL_MS = 5000;

      while (Date.now() - started < TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, INTERVAL_MS));
        try {
          const statusAuth = await getAccessToken();
          const sRes = await fetch(
            `/api/idea-status?projectId=${minidevIdeaId}`,
            {
              headers: statusAuth
                ? { Authorization: `Bearer ${statusAuth}` }
                : {},
            },
          );
          const sData = await sRes.json();
          if (sData.status === "live" || sData.isLive === true) {
            setSuccess(true);
            return;
          }
        } catch {
          // transient poll error — keep trying
        }
      }

      setError(
        "Deploy is taking longer than expected. Refresh the token page in a minute.",
      );
      setSubmitting(false);
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-6 max-w-sm mx-auto">
        <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mb-5">
          <FaCheckCircle className="w-8 h-8 text-green-500" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-2">
          You&apos;re live!
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed mb-8">
          Your app is now running with your own API keys. It may take a minute
          to redeploy.
        </p>
        <button
          // Land on the app page, not the coin page. The user just deployed
          // their app — they want to see it running, not the token's market
          // surface. /app/<minidevIdeaId> resolves via the lookup widened in
          // 47b7625 (matches both tokenApps.id and minidevProjectId).
          onClick={() => router.push(`/app/${minidevIdeaId}`)}
          className="text-sm text-muted-foreground hover:text-foreground underline transition-colors"
        >
          Open app page
        </button>
      </div>
    );
  }

  if (loadingKeys) {
    return (
      <FaCircleNotch className="w-6 h-6 text-muted-foreground animate-spin" />
    );
  }

  if (alreadyLive) {
    // Project already deployed with the creator's keys. Don't show the form
    // again — they'd just retype keys we already have, and the redeploy gate
    // would refuse anyway. Offer the live URL + a back link instead.
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-6 max-w-sm mx-auto">
        <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mb-5">
          <FaCheckCircle className="w-8 h-8 text-green-500" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-2">
          Your app is already live
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed mb-8">
          You&apos;ve already gone live with your production keys. There&apos;s
          nothing more to do here.
        </p>
        {alreadyLive.previewUrl ? (
          <a
            href={alreadyLive.previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-foreground bg-secondary border border-border rounded-full px-5 py-2 hover:border-border-hover transition-colors mb-4"
          >
            Open live app
          </a>
        ) : null}
        <button
          // App page, not coin page — the user already went live, they want
          // to see their deployed app, not jump back to the token market view.
          onClick={() => router.push(`/app/${minidevIdeaId}`)}
          className="text-sm text-muted-foreground hover:text-foreground underline transition-colors"
        >
          Open app page
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-sm w-full mx-auto">
      {/* Connected Wallet */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
          Connected Wallet <span className="text-red-400">*</span>
        </label>
        <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5">
          {externalWallet ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FaCheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />
                <span className="text-sm font-mono text-foreground">
                  {externalWallet.address.slice(0, 6)}...
                  {externalWallet.address.slice(-4)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => connectWallet()}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Switch
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => connectWallet()}
              className="w-full text-sm font-medium text-muted-foreground hover:text-foreground transition-colors text-left"
            >
              Connect a wallet
            </button>
          )}
        </div>
        {externalWallet && !isCorrectWallet && (
          <p className="text-xs text-red-500 mt-1.5 px-1">
            Wrong wallet. Connect the creator wallet ({tokenAdmin!.slice(0, 6)}
            ...{tokenAdmin!.slice(-4)}).
          </p>
        )}
      </div>

      {/* Supabase Status — read-only display + health banner. Auto-provisioned
          per project during generation; this section just shows the current
          state. If health is bad (auth expired, quota exhausted) the user is
          warned BEFORE they hit Go Live so they can resolve in their Supabase
          dashboard rather than have the redeploy fail mid-pipeline. */}
      {supabaseConnected && (
        <div>
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
            Supabase
          </label>
          <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <FaCheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />
              <span className="text-sm font-medium text-foreground">
                {supabaseConnected.organizationName ?? "Connected"}
                {supabaseHealth?.plan && supabaseHealth.plan !== "unknown" ? (
                  <span className="ml-2 text-xs text-muted-foreground capitalize">
                    ({supabaseHealth.plan} plan)
                  </span>
                ) : null}
              </span>
            </div>
            {supabaseHealth && !supabaseHealth.authValid && (
              <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2">
                <p className="text-xs text-red-600 dark:text-red-400">
                  <strong>Your Supabase session expired.</strong> Reconnect
                  your Supabase account in settings before going live.
                </p>
              </div>
            )}
            {supabaseHealth?.authValid && supabaseHealth.quotaExceeded && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2">
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  <strong>
                    Supabase free tier limit reached ({supabaseHealth.quotaUsed}/
                    {supabaseHealth.quotaLimit} projects).
                  </strong>{" "}
                  Delete an unused project at{" "}
                  <a
                    href="https://supabase.com/dashboard/projects"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-medium hover:no-underline"
                  >
                    supabase.com/dashboard
                  </a>{" "}
                  or upgrade before going live.
                </p>
              </div>
            )}
            {supabaseHealth?.authValid &&
              !supabaseHealth.quotaExceeded &&
              supabaseHealth.unreachable && (
                <div className="rounded-lg bg-muted/50 border border-border px-3 py-2">
                  <p className="text-xs text-muted-foreground">
                    Couldn&apos;t verify Supabase quota right now. Proceeding
                    is fine; if you&apos;re at the free-tier limit, the deploy
                    will surface that error.
                  </p>
                </div>
              )}
          </div>
        </div>
      )}

      {/* Dynamic API Key Fields */}
      {requiredKeys.map((key) => (
        <div key={key.envVarName}>
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
            {key.displayName} <span className="text-red-400">*</span>
          </label>
          <div className="bg-secondary border border-border rounded-2xl px-4 py-3.5 focus-within:border-border-hover transition-colors">
            <input
              type={key.isPublic ? "text" : "password"}
              placeholder={key.envVarName}
              value={keyValues[key.envVarName] || ""}
              onChange={(e) =>
                setKeyValues((prev) => ({
                  ...prev,
                  [key.envVarName]: e.target.value,
                }))
              }
              required
              className="w-full bg-transparent border-none focus:outline-none text-foreground placeholder-text-muted text-sm"
            />
          </div>
          <p className="text-xs text-muted-foreground mt-1.5 px-1">
            {key.description}
          </p>
          {key.steps.length > 0 && (
            <ol className="text-xs text-muted-foreground mt-1 px-1 list-decimal list-inside space-y-0.5">
              {key.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          )}
        </div>
      ))}

      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-3">
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={
          !externalWallet ||
          !isCorrectWallet ||
          submitting ||
          // If Supabase is connected but unhealthy (auth expired or quota
          // exhausted), block submit. unreachable=true does NOT block — the
          // probe might just be flaky.
          (supabaseConnected !== null &&
            supabaseHealth !== null &&
            (!supabaseHealth.authValid || supabaseHealth.quotaExceeded))
        }
        className="w-full py-3.5 rounded-2xl bg-text text-bg text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
      >
        {submitting ? (
          <span className="flex items-center justify-center gap-2">
            <FaCircleNotch className="w-4 h-4 animate-spin" />
            Deploying...
          </span>
        ) : (
          "Go Live"
        )}
      </button>
    </form>
  );
}

export default function GoLivePage({ params }: { params: ParamsPromise }) {
  const { id } = use(params);
  const [minidevIdeaId, setMinidevIdeaId] = useState<string | null>(null);
  const [minidevBuildStatus, setMinidevBuildStatus] = useState<string | null>(
    null,
  );
  const [tokenSource, setTokenSource] = useState<string | null>(null);
  const [tokenAdmin, setTokenAdmin] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/our-token?contractAddress=${id}`)
      .then((r) => r.json())
      .then((json) => {
        setMinidevIdeaId(json.data?.minidevIdeaId ?? null);
        setMinidevBuildStatus(json.data?.minidevBuildStatus ?? null);
        setTokenSource(json.data?.tokenSource ?? null);
        setTokenAdmin(json.data?.tokenAdmin ?? null);
      })
      .catch(() => {
        setMinidevIdeaId(null);
        setTokenAdmin(null);
      })
      .finally(() => setLoading(false));
  }, [id]);

  // Determine which go-live flow to show:
  // - "Describe your idea" tokens have minidevBuildStatus set to "building" or "preview_ready"
  //   by the immediateGeneration flow. Launchpad tokens start at "pending" and go through
  //   the volume monitor which sets them to "completed" directly.
  // - We check for "building" OR "preview_ready" status as the discriminator.
  //   Launchpad tokens that went through volume monitor have status "completed" by the time
  //   they reach the go-live page (volume monitor deploys the launchpad, then sends setup email).
  const isIdeaFlow =
    minidevBuildStatus === "preview_ready" || minidevBuildStatus === "building";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-border flex items-center gap-4">
        <Link href={`/coin/${id}`}>
          <button className="font-normal text-foreground bg-background border border-border rounded-full px-4 h-9 inline-flex items-center gap-1.5 hover:border-border-hover transition-colors text-sm">
            <IoArrowBack className="w-4 h-4" /> Back
          </button>
        </Link>
        <div>
          <h1 className="text-base font-bold text-foreground leading-tight">
            Go Live
          </h1>
          <p className="text-xs text-muted-foreground">
            {isIdeaFlow
              ? "Add your API keys to take your preview app live"
              : "Connect your credentials to deploy your app"}
          </p>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 flex items-center justify-center px-5 py-12">
        {loading ? (
          <FaCircleNotch className="w-6 h-6 text-muted-foreground animate-spin" />
        ) : !minidevIdeaId ? (
          <div className="text-center">
            <p className="text-sm text-muted-foreground mb-4">
              This token doesn&apos;t have a minidev app attached.
            </p>
            <Link
              href={`/coin/${id}`}
              className="text-sm underline text-muted-foreground hover:text-foreground"
            >
              Go back
            </Link>
          </div>
        ) : isIdeaFlow ? (
          <IdeaGoLiveForm
            contractAddress={id}
            minidevIdeaId={minidevIdeaId}
            tokenAdmin={tokenAdmin}
          />
        ) : (
          <GoLiveForm
            contractAddress={id}
            minidevIdeaId={minidevIdeaId}
            tokenAdmin={tokenAdmin}
          />
        )}
      </div>
    </div>
  );
}
