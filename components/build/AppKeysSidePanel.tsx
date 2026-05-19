"use client";

/**
 * AppKeysSidePanel — slide-in editor for the creator's API keys, available
 * throughout the Continue Building flow.
 *
 * Replaces the standalone /app/[appId]/go-live page for the chat-style
 * apps: the creator can now view + update their keys at any time without
 * leaving the chat. Saving triggers a redeploy via the same go-live API
 * that the dedicated form used; the panel polls the build status until it
 * sees the app go `live` and then surfaces a success state.
 *
 * UX rules per the 2026-05-15 spec:
 *   - Manual-open only (the chat banner / Continue Building dot are the
 *     entry points; this panel never auto-opens)
 *   - Slide-in from the right, full-height, fixed width on desktop, full
 *     width on mobile
 *   - Backdrop overlay; click-outside / Esc closes
 *   - "Save & Redeploy" button (explicit) — disabled until a value is
 *     present in at least one of the required fields (or the form has
 *     never been filled and the creator is editing an existing key)
 *   - After save: show "Redeploying with your new keys…" status, poll
 *     for live, then success state. iframe in PreviewPanel keys off
 *     livePreviewUrl which refreshes naturally when the deployment lands.
 */

import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";
import { IoClose } from "react-icons/io5";

type RequiredKey = {
  envVarName: string;
  displayName: string;
  description: string;
  isPublic: boolean;
  steps: string[];
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** Token address for the api/v1/coin/<addr>/apps/<id>/go-live endpoint. */
  tokenAddress: string;
  appId: string;
  /** Minidev project id, used to fetch the required-keys list. */
  minidevProjectId: string;
  /**
   * Set of env-var names the creator has flagged as glowing — the most recent
   * generation surfaced these as newly-required. Empty set = no glow. The
   * matching fields get a subtle amber ring + a "new" pill.
   */
  glowingEnvVars?: ReadonlySet<string>;
  /** Called after a successful save + deploy so the parent can clear any
   *  pulsing UI states (notification dot, banner glow, etc.). */
  onSaveSuccess?: () => void;
};

export default function AppKeysSidePanel({
  open,
  onClose,
  tokenAddress,
  appId,
  minidevProjectId,
  glowingEnvVars,
  onSaveSuccess,
}: Props) {
  const { getAccessToken } = usePrivy();

  const [requiredKeys, setRequiredKeys] = useState<RequiredKey[]>([]);
  const [keyValues, setKeyValues] = useState<Record<string, string>>({});
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [phase, setPhase] = useState<"idle" | "saving" | "redeploying" | "success" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);

  // Supabase connection state. Auto-provisioning at deploy time requires the
  // creator's Supabase OAuth connection on their wallet (per-wallet, not
  // per-project). Without it the backend can't spin up a Supabase project →
  // any deployed app that needs DB will fail at the keys → redeploy step.
  // This block surfaces the Connect button inline so creators don't have to
  // hunt for it under the legacy /coin/[id]/go-live page.
  const [supabaseConnected, setSupabaseConnected] = useState<boolean | null>(null);
  const [supabaseConnecting, setSupabaseConnecting] = useState(false);
  const SUPABASE_CV_KEY = `crystals_supabase_cv_${tokenAddress}`;

  // Close on Esc — only when the panel is open, so we don't intercept Esc
  // from other components when the panel is hidden.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "saving" && phase !== "redeploying") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, phase, onClose]);

  // Lock body scroll while the panel is open so the chat surface behind it
  // doesn't drift when the user scrolls a long required-keys form.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Fetch the required-keys list when the panel opens. We refetch every
  // open rather than caching across opens so that newly-required keys
  // surfaced by recent generations are always reflected.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingKeys(true);
    setError(null);
    (async () => {
      try {
        const authToken = await getAccessToken();
        const res = await fetch(
          `/api/idea-status?projectId=${encodeURIComponent(minidevProjectId)}`,
          { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} },
        );
        const data = await res.json();
        if (cancelled) return;
        const keys: RequiredKey[] = data.requiredKeys || [];
        setRequiredKeys(keys);
        // Preserve any values the creator has already typed across re-fetches
        // (e.g., they typed half a value, switched tab, came back). New keys
        // get an empty string slot.
        setKeyValues((prev) => {
          const next: Record<string, string> = {};
          for (const k of keys) next[k.envVarName] = prev[k.envVarName] ?? "";
          return next;
        });
      } catch {
        if (!cancelled) setError("Failed to load required keys");
      } finally {
        if (!cancelled) setLoadingKeys(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, minidevProjectId, getAccessToken]);

  // Check whether the user's wallet has Supabase OAuth connected. Reuses
  // the legacy /coin/[tokenAddress]/go-live/supabase-status endpoint — same
  // per-wallet check, just exposed through a different surface here. Runs
  // every time the panel opens so the indicator reflects post-OAuth state
  // when the user comes back from a connect redirect.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const authToken = await getAccessToken();
        if (!authToken) return;
        const res = await fetch(
          `/api/v1/coin/${tokenAddress}/go-live/supabase-status`,
          { headers: { Authorization: `Bearer ${authToken}` } },
        );
        if (!res.ok) {
          if (!cancelled) setSupabaseConnected(false);
          return;
        }
        const data = await res.json();
        if (!cancelled) setSupabaseConnected(!!data.connected);
      } catch {
        if (!cancelled) setSupabaseConnected(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, tokenAddress, getAccessToken]);

  // Disconnect the current Supabase connection so the user can reconnect
  // a different org/account. Per-wallet: this clears it for every future
  // app the creator builds. Does NOT delete previously-provisioned
  // Supabase projects (those stay tied to the apps they were created for).
  const [supabaseDisconnecting, setSupabaseDisconnecting] = useState(false);
  async function disconnectSupabase() {
    if (supabaseDisconnecting) return;
    if (!window.confirm(
      "Disconnect Supabase? Every future app you build will need a Supabase connection to auto-provision a database. Existing app databases are NOT affected."
    )) {
      return;
    }
    setSupabaseDisconnecting(true);
    setError(null);
    try {
      const authToken = await getAccessToken();
      if (!authToken) {
        setError("Not signed in.");
        return;
      }
      const res = await fetch("/api/v1/auth/supabase/save", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Failed to disconnect Supabase.");
        return;
      }
      setSupabaseConnected(false);
    } catch {
      setError("Failed to disconnect Supabase.");
    } finally {
      setSupabaseDisconnecting(false);
    }
  }

  // Kick off the Supabase OAuth flow. Stores the PKCE code-verifier + a
  // return URL so the callback handler in BuildExperienceClient can finish
  // the exchange and re-open this panel.
  async function connectSupabase() {
    if (supabaseConnecting) return;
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
      localStorage.setItem(SUPABASE_CV_KEY, data.codeVerifier);
      localStorage.setItem(
        "supabase_return_url",
        `/app/${appId}/build?keys=open`,
      );
      window.location.href = data.authorizationUrl;
    } catch {
      setError("Failed to initiate Supabase connection.");
      setSupabaseConnecting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (phase === "saving" || phase === "redeploying") return;

    // Skip the missing-values check entirely when the app has no required
    // keys. Apps with zero integrations (pure UI games, etc.) still need
    // a path from preview_ready → live, and a no-op submit that triggers
    // a redeploy is the simplest way to get there. The backend accepts an
    // empty apiKeys object as a valid "deploy with platform defaults"
    // signal.
    if (requiredKeys.length > 0) {
      const missing = requiredKeys.filter((k) => !keyValues[k.envVarName]?.trim());
      if (missing.length > 0) {
        setError(`Missing: ${missing.map((k) => k.displayName).join(", ")}`);
        return;
      }
    }

    setPhase("saving");
    setError(null);

    try {
      const authToken = await getAccessToken();
      const res = await fetch(
        `/api/v1/coin/${tokenAddress}/apps/${appId}/go-live`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ apiKeys: keyValues }),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 202) {
        setError(data.error || "Failed to save keys. Try again.");
        setPhase("error");
        return;
      }

      // POST accepted → backend is redeploying. Poll the apps endpoint
      // until our app's minidevBuildStatus flips to `live` (matches the
      // legacy AppGoLiveForm polling shape).
      setPhase("redeploying");
      const started = Date.now();
      const TIMEOUT_MS = 5 * 60 * 1000;
      const INTERVAL_MS = 5000;

      while (Date.now() - started < TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, INTERVAL_MS));
        try {
          const auth2 = await getAccessToken();
          const sres = await fetch(`/api/v1/coin/${tokenAddress}/apps`, {
            headers: auth2 ? { Authorization: `Bearer ${auth2}` } : {},
            cache: "no-store",
          });
          if (!sres.ok) continue;
          const sjson = await sres.json();
          const match = (sjson.apps || []).find(
            (a: { id: string; minidevBuildStatus?: string | null; isLive?: boolean }) =>
              a.id === appId,
          );
          const reachedLive =
            match && (match.minidevBuildStatus === "live" || match.isLive === true);
          if (reachedLive) {
            setPhase("success");
            onSaveSuccess?.();
            return;
          }
          if (match && match.minidevBuildStatus === "failed") {
            setError("Redeploy failed. Try again.");
            setPhase("error");
            return;
          }
        } catch {
          // swallow — keep polling until timeout
        }
      }

      // Timed out without seeing `live`. The deploy may still finish in the
      // background; surface the situation honestly rather than pretend
      // success or mock the state.
      setError(
        "The redeploy is taking longer than expected. It may still finish — close this and check back in a minute.",
      );
      setPhase("error");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setPhase("error");
    }
  }

  if (!open) return null;

  return (
    <>
      {/* Backdrop — click to close, but only when not mid-deploy. We don't
          want the creator accidentally closing during a 60-90s redeploy
          and losing the success/error feedback. */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={() => {
          if (phase !== "saving" && phase !== "redeploying") onClose();
        }}
        aria-hidden="true"
      />

      {/* Slide-in panel. translate-x-0 when open is the default render;
          the parent renders nothing when closed (no slide-out animation
          on close — keeps the component simple, matches the dismiss-banner
          rule that other surfaces don't animate either). */}
      <aside
        className="fixed top-0 right-0 z-50 h-full w-full sm:w-[440px] bg-background border-l border-border shadow-2xl flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-label="API keys editor"
      >
        {/* Header — sticky so it stays visible if the form scrolls. */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <div>
            <h2 className="text-base font-semibold text-foreground">API Keys</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Save & redeploy with your own keys
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase === "saving" || phase === "redeploying"}
            className="p-2 -m-2 text-foreground/60 hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Close API keys editor"
          >
            <IoClose className="text-xl" />
          </button>
        </div>

        {/* Body — scrollable. */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loadingKeys ? (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground py-12">
              <FaCircleNotch className="animate-spin" /> Loading required keys…
            </div>
          ) : phase === "success" ? (
            <div className="text-center py-12">
              <FaCheckCircle className="w-10 h-10 mx-auto text-green-500 mb-3" />
              <p className="text-sm font-semibold text-foreground">
                Your app is live with your own keys.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                The preview will refresh momentarily.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-5 py-2 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Supabase connection block. Auto-provisioning fails silently
                  with "Failed to provision Supabase project" if the wallet
                  hasn't OAuth-connected Supabase, so we surface the connect
                  CTA right here above the API-keys form. */}
              {supabaseConnected === false ? (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Connect Supabase
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Required to spin up a database for this app. We'll
                      auto-provision a fresh Supabase project under your org
                      on the next redeploy.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={connectSupabase}
                    disabled={supabaseConnecting || phase === "saving" || phase === "redeploying"}
                    className="w-full px-4 py-2.5 rounded-lg bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {supabaseConnecting ? (
                      <>
                        <FaCircleNotch className="animate-spin" /> Redirecting…
                      </>
                    ) : (
                      "Connect Supabase →"
                    )}
                  </button>
                </div>
              ) : supabaseConnected === true ? (
                <div className="rounded-2xl border border-green-500/30 bg-green-500/5 px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <FaCheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />
                    <span className="text-xs font-semibold text-foreground flex-1">
                      Supabase connected
                    </span>
                    <button
                      type="button"
                      onClick={disconnectSupabase}
                      disabled={
                        supabaseDisconnecting ||
                        phase === "saving" ||
                        phase === "redeploying"
                      }
                      className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
                    >
                      {supabaseDisconnecting ? "Disconnecting…" : "Disconnect"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 ml-6 leading-snug">
                    Future apps will auto-provision a database on first deploy.
                  </p>
                </div>
              ) : null}

              {requiredKeys.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-4 text-sm text-muted-foreground">
                  This app doesn't require any external API keys yet.
                  Anything you add via the chat will appear here.
                </div>
              ) : (
                requiredKeys.map((k) => {
                  const isGlowing = !!glowingEnvVars?.has(k.envVarName);
                  return (
                    <div
                      key={k.envVarName}
                      className={`space-y-1.5 rounded-xl p-3 -mx-1 transition-shadow ${
                        isGlowing
                          ? "ring-2 ring-amber-400/40 bg-amber-500/5"
                          : ""
                      }`}
                    >
                      <label className="block">
                        <span className="text-xs font-medium text-foreground">
                          {k.displayName}{" "}
                          {k.isPublic ? (
                            <span className="text-[10px] uppercase tracking-wide text-muted-foreground ml-1">
                              public
                            </span>
                          ) : null}
                          {isGlowing ? (
                            <span className="text-[10px] uppercase tracking-wide text-amber-600 ml-1 px-1.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30">
                              new
                            </span>
                          ) : null}
                        </span>
                        {k.description ? (
                          <span className="block text-[10px] text-muted-foreground mt-0.5">
                            {k.description}
                          </span>
                        ) : null}
                        <input
                          type={k.isPublic ? "text" : "password"}
                          value={keyValues[k.envVarName] ?? ""}
                          onChange={(e) =>
                            setKeyValues((prev) => ({
                              ...prev,
                              [k.envVarName]: e.target.value,
                            }))
                          }
                          disabled={phase === "saving" || phase === "redeploying"}
                          className="w-full mt-2 px-3 py-2.5 rounded-lg border border-border bg-secondary text-foreground text-sm focus:outline-none focus:border-gray-400 disabled:opacity-50"
                          placeholder={
                            k.isPublic ? "public value" : "paste secret value"
                          }
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </label>
                      {k.steps?.length ? (
                        <details className="text-[10px] text-muted-foreground">
                          <summary className="cursor-pointer">
                            How to get this
                          </summary>
                          <ol className="list-decimal list-inside space-y-0.5 mt-1">
                            {k.steps.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ol>
                        </details>
                      ) : null}
                    </div>
                  );
                })
              )}

              {error ? (
                <p className="text-xs text-red-500 px-1">{error}</p>
              ) : null}

              {/* Submit button stays inside the form so Enter-to-submit works.
                  Disabled only during in-flight saves — apps with zero
                  required keys can still submit (the click triggers a
                  redeploy with an empty keys payload, flipping the app
                  from preview_ready → live without any creator input).
                  Without this, key-free apps were locked into preview-
                  mode permanently from this UI surface. */}
              <button
                type="submit"
                disabled={
                  phase === "saving" || phase === "redeploying"
                }
                className="w-full py-3 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity flex items-center justify-center gap-2"
              >
                {phase === "saving" ? (
                  <>
                    <FaCircleNotch className="animate-spin" /> Saving…
                  </>
                ) : phase === "redeploying" ? (
                  <>
                    <FaCircleNotch className="animate-spin" /> Redeploying with your new keys…
                  </>
                ) : requiredKeys.length === 0 ? (
                  "Deploy to live"
                ) : (
                  "Save & Redeploy"
                )}
              </button>

              <p className="text-[10px] text-muted-foreground text-center px-2">
                A redeploy takes about a minute. The preview iframe will refresh once it's done.
              </p>
            </form>
          )}
        </div>
      </aside>
    </>
  );
}
