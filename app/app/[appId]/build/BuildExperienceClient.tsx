"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";
import { IoArrowBack } from "react-icons/io5";
import { FiArrowUpRight } from "react-icons/fi";
import { getStoredJobId, setStoredJobId, useMinidevJob } from "@/hooks/useMinidevJob";
import { useMinidevChat } from "@/hooks/useMinidevChat";
import ChatPanel from "@/components/build/ChatPanel";
import PreviewPanel from "@/components/build/PreviewPanel";
import DownloadCodeButton from "@/components/build/DownloadCodeButton";
import AppKeysSidePanel from "@/components/build/AppKeysSidePanel";

/**
 * Top-level client wrapper for the build experience. Handles:
 *   - Privy creator gate (UX only — proxies re-verify server-side)
 *   - Wires the chat hook and the active-job hook together: when chat
 *     returns a jobId, we start polling it; when polling reaches a
 *     terminal state, the preview iframe takes over with the final URL
 *   - Stable per-app sessionId stored in localStorage so messages thread
 *     across page reloads
 *   - Mobile pane toggle (chat ↔ preview)
 */

export type BuildExperienceClientProps = {
  appId: string;
  appName: string;
  tokenSymbol: string;
  tokenAddress: string;
  creatorWallet: string;
  previewUrl: string | null;
  initialBuildStatus: string | null;
  /** Minidev project id — used by the keys side panel to fetch required-keys
   *  and by the follow-up key-diff detector that drives the glow signal. */
  minidevProjectId: string;
};

function getOrCreateSessionId(appId: string): string {
  if (typeof window === "undefined") return `srv-${appId}`;
  const key = `minidev:session:${appId}`;
  try {
    let id = window.localStorage.getItem(key);
    if (!id) {
      id = `${appId}-${crypto.randomUUID()}`;
      window.localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `${appId}-${Date.now()}`;
  }
}

export default function BuildExperienceClient({
  appId,
  appName,
  tokenSymbol,
  tokenAddress,
  creatorWallet,
  previewUrl,
  initialBuildStatus,
  minidevProjectId,
}: BuildExperienceClientProps) {
  const router = useRouter();
  const { ready, authenticated, user, getAccessToken } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase() ?? null;

  const [activeJobId, setActiveJobIdState] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"chat" | "preview">("chat");
  const sessionId = useMemo(() => getOrCreateSessionId(appId), [appId]);

  // Keys side panel state — opened from the chat banner OR (future) from
  // the Continue Building button. Closed by default; we never auto-open.
  const [isKeysPanelOpen, setIsKeysPanelOpen] = useState(false);

  // `keysMissing` is normally derived from `initialBuildStatus` (the
  // server-rendered DB enum). After a successful save the backend flips
  // is_live=true and the DB enum follows, but the webhook → DB update can
  // lag the redeploy by 60-90s. Without this local override, the chat
  // banner would briefly re-appear after the panel's success screen closes,
  // because the server prop is still "preview_ready". Set this true when
  // the side-panel reports a save succeeded; once true it sticks for the
  // mount lifetime (router.refresh() reloads the page, which resets it
  // alongside the now-updated initialBuildStatus).
  const [hasSavedKeys, setHasSavedKeys] = useState(false);

  // Glow state for newly-surfaced required keys. The set holds envVarNames
  // that appeared in /api/idea-status?projectId= after a terminal job but
  // weren't in the previous snapshot. When non-empty, the chat banner
  // pulses; the side panel highlights the matching fields with a "new"
  // pill + amber ring. The set clears when the panel is opened (user has
  // seen the signal) OR when a save succeeds (problem resolved).
  const [glowingEnvVars, setGlowingEnvVars] = useState<Set<string>>(new Set());
  const prevRequiredKeysRef = useRef<Set<string> | null>(null);

  // Supabase OAuth callback handler. When the user clicks "Connect Supabase"
  // in the keys side panel, we redirect them through Supabase's PKCE OAuth
  // flow. On return, Supabase appends ?supabase_code=...&supabase_state=...
  // to the URL. The panel-side code stashed the PKCE code_verifier in
  // localStorage; we exchange it here and re-open the panel so the creator
  // lands back where they left off with the green "Connected" indicator.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("supabase_code");
    const state = params.get("supabase_state");
    if (!code || !state) return;

    const cvKey = `crystals_supabase_cv_${tokenAddress}`;
    const codeVerifier = localStorage.getItem(cvKey);
    if (!codeVerifier) return;
    localStorage.removeItem(cvKey);

    let cancelled = false;
    (async () => {
      try {
        // Step 1: exchange the OAuth code for tokens (legacy callback —
        // returns tokens to the client, does NOT persist server-side).
        const exchangeRes = await fetch("/api/auth/supabase/callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, state, codeVerifier }),
        });
        if (cancelled) return;
        const exchangeData = await exchangeRes.json().catch(() => ({}));

        // Strip the OAuth params from the URL regardless of outcome so a
        // refresh doesn't re-attempt the exchange (the code is one-shot).
        const url = new URL(window.location.href);
        url.searchParams.delete("supabase_code");
        url.searchParams.delete("supabase_state");
        url.searchParams.delete("keys");
        window.history.replaceState({}, "", url.toString());

        if (!exchangeRes.ok) {
          console.warn("[supabase-callback] exchange failed:", exchangeData);
          setIsKeysPanelOpen(true);
          return;
        }

        // Step 2: persist the connection to the minidev-backend so the next
        // supabase-status check returns connected:true (and so future apps
        // by this same wallet skip the OAuth entirely). Without this, the
        // panel re-opens still showing "Connect Supabase".
        try {
          const authToken = await getAccessToken();
          if (authToken) {
            const persistRes = await fetch("/api/v1/auth/supabase/save", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${authToken}`,
              },
              body: JSON.stringify({
                accessToken: exchangeData.accessToken,
                refreshToken: exchangeData.refreshToken,
                expiresIn: exchangeData.expiresIn,
                organization: exchangeData.organization ?? null,
              }),
            });
            if (!persistRes.ok) {
              const errData = await persistRes.json().catch(() => ({}));
              console.warn("[supabase-callback] persist failed:", errData);
            }
          }
        } catch (persistErr) {
          console.warn("[supabase-callback] persist threw:", persistErr);
        }

        if (cancelled) return;
        // Re-open the panel so the user lands back where they were; the
        // status useEffect inside the panel will now see connected:true.
        setIsKeysPanelOpen(true);
      } catch (err) {
        console.warn("[supabase-callback] exchange threw:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tokenAddress]);

  // Track whether we've ever seen this job complete, so we don't re-fire
  // the key-diff check on every render. Same pattern as the chat reload
  // ref above — keyed on job.id.
  const keyDiffCheckedJobIdRef = useRef<string | null>(null);

  // Restore in-flight job on mount.
  useEffect(() => {
    const stored = getStoredJobId(appId);
    if (stored) setActiveJobIdState(stored);
  }, [appId]);

  const setActiveJobId = (jobId: string | null) => {
    setActiveJobIdState(jobId);
    setStoredJobId(appId, jobId);
  };

  const { job, error: jobError, isPolling, isTerminal } = useMinidevJob({
    appId,
    jobId: activeJobId,
    enabled: authenticated && connectedWallet === creatorWallet.toLowerCase(),
  });

  const chat = useMinidevChat({
    appId,
    sessionId,
    enabled: authenticated && connectedWallet === creatorWallet.toLowerCase(),
  });

  // Resolve the URL the preview iframe should load. Job's vercel/preview
  // url wins (freshest), then the persisted app URL, then null.
  const livePreviewUrl =
    job?.result?.vercelUrl ||
    job?.result?.previewUrl ||
    previewUrl ||
    null;

  // `buildStatus` feeds the live status chip and the preview overlay — it
  // MUST only reflect an in-flight generation job, not the DB-level app
  // lifecycle. Falling back to `initialBuildStatus` ("preview_ready" / "live")
  // when no job is active was the cause of the perpetual "Working on it…"
  // bubble: BuildStatusBubble saw a non-empty `status` it didn't recognize
  // (not "processing"/"pending"/"failed" and not in TERMINAL_STATUSES) so it
  // fell through to the generic fallback and stayed visible forever after
  // the user navigated back to an already-built app. Drop the fallback —
  // when there's no live job, the bubble should not render at all.
  const buildStatus =
    job?.status || job?.result?.statusMessage || null;

  // When a follow-up job lands terminal, the worker has just persisted the
  // AI summary to the chat history table. Pull a fresh copy so the panel
  // reflects what the assistant did. Without this, only the user's
  // optimistic bubble shows and the AI side appears blank until refresh.
  const lastReloadedJobIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!job?.id || !isTerminal) return;
    if (lastReloadedJobIdRef.current === job.id) return;
    lastReloadedJobIdRef.current = job.id;
    void chat.reload();
  }, [job?.id, isTerminal, chat]);

  // (E) Detect NEW required API keys surfaced by the most recent
  // generation and glow the banner + side-panel field for each one.
  //
  // Approach: fetch /api/idea-status after every terminal job and diff
  // against the previously-known set of envVarName values. Names that
  // appear NOW but weren't there before are "new" — the user just asked
  // for a service that needs a key they haven't added yet. Frontend-only
  // detection (no backend change required) — the price is one small
  // network call per terminal job.
  //
  // The diff is intentionally insensitive to keys being REMOVED — a key
  // disappearing from the required list isn't a glow-worthy event for
  // the creator, just a no-op. Only additions glow.
  useEffect(() => {
    if (!job?.id || !isTerminal || !minidevProjectId) return;
    if (keyDiffCheckedJobIdRef.current === job.id) return;
    keyDiffCheckedJobIdRef.current = job.id;
    let cancelled = false;
    (async () => {
      try {
        const authToken = await getAccessToken();
        const res = await fetch(
          `/api/idea-status?projectId=${encodeURIComponent(minidevProjectId)}`,
          { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} },
        );
        const data = await res.json();
        if (cancelled) return;
        const currentNames = new Set<string>(
          (data.requiredKeys || []).map((k: { envVarName: string }) => k.envVarName),
        );

        if (prevRequiredKeysRef.current === null) {
          // First-ever snapshot for this mount; we can't diff anything yet,
          // just seed the baseline so the NEXT terminal job's diff is
          // meaningful.
          prevRequiredKeysRef.current = currentNames;
          return;
        }

        const newKeys = Array.from(currentNames).filter(
          (name) => !prevRequiredKeysRef.current?.has(name),
        );
        prevRequiredKeysRef.current = currentNames;

        if (newKeys.length > 0) {
          setGlowingEnvVars((prev) => {
            const next = new Set(prev);
            for (const k of newKeys) next.add(k);
            return next;
          });
        }
      } catch {
        // Diff is best-effort; failure here just means no glow this round.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [job?.id, isTerminal, minidevProjectId, getAccessToken]);

  // Seed prevRequiredKeysRef on first mount so the very first follow-up
  // job after the panel opens can detect newly-added keys (vs treating
  // the initial fetch as "all of these are new").
  useEffect(() => {
    if (prevRequiredKeysRef.current !== null || !minidevProjectId) return;
    let cancelled = false;
    (async () => {
      try {
        const authToken = await getAccessToken();
        const res = await fetch(
          `/api/idea-status?projectId=${encodeURIComponent(minidevProjectId)}`,
          { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} },
        );
        const data = await res.json();
        if (cancelled) return;
        const currentNames = new Set<string>(
          (data.requiredKeys || []).map((k: { envVarName: string }) => k.envVarName),
        );
        if (prevRequiredKeysRef.current === null) {
          prevRequiredKeysRef.current = currentNames;
        }
      } catch {
        // best-effort seed; falls through to the per-job effect on the
        // next terminal job
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [minidevProjectId, getAccessToken]);

  // ---- Auth states ----
  if (!ready) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-foreground/60">Checking authentication…</p>
      </div>
    );
  }
  if (!authenticated || !connectedWallet) {
    return (
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="max-w-md text-center">
          <p className="text-foreground mb-4">Sign in to keep building this app.</p>
          <p className="text-sm text-foreground/60">
            Only the wallet that launched this app can continue building it.
          </p>
        </div>
      </div>
    );
  }
  if (connectedWallet !== creatorWallet.toLowerCase()) {
    // Don't acknowledge the build URL exists for a non-creator. Mirror the
    // server-side 404 behavior in requireAppCreator.
    return (
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-funnel-display text-foreground mb-2">Not found</h1>
          <p className="text-sm text-foreground/60 mb-6">
            This page is only available to the wallet that launched the app.
          </p>
          <Link
            href={`/app/${appId}`}
            // No prefetch on a back-link — it fires a wasted GET on every
            // editor-page load (Next.js auto-prefetches links in viewport),
            // and that GET hits `/app/[appId]` which the editor only needs
            // when the user actually clicks Back. Cuts an unnecessary 404
            // when appId is a minidev project id (lookup falls through OR
            // user navigates away before the prefetch resolves).
            prefetch={false}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-full border border-border hover:border-border-hover bg-background text-foreground"
          >
            <IoArrowBack /> Back to app
          </Link>
        </div>
      </div>
    );
  }

  // ---- Authorized — render the build experience ----

  return (
    <>
      {/* Top bar: back, app name, download/open actions */}
      <div className="flex justify-between items-center px-2.5 md:px-5 pt-3 flex-shrink-0 gap-3">
        <button
          onClick={() => router.push(`/app/${appId}`)}
          className="font-normal text-foreground bg-background border border-border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-border-hover cursor-pointer"
        >
          <IoArrowBack /> Back
        </button>

        <div className="hidden md:block flex-1 text-center text-foreground/80 truncate">
          <span className="font-funnel-display text-base">{appName}</span>
          {tokenSymbol ? <span className="text-foreground/50 ml-2">${tokenSymbol}</span> : null}
        </div>

        <div className="flex items-center gap-2">
          <DownloadCodeButton appId={appId} />
          {livePreviewUrl ? (
            <Link
              href={livePreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-normal text-foreground bg-background border border-border rounded-full px-3 md:px-4 h-[6vh] inline-flex items-center gap-1 hover:border-border-hover"
            >
              Open <FiArrowUpRight />
            </Link>
          ) : null}
        </div>
      </div>

      {/* Mobile pane toggle */}
      <div className="lg:hidden flex justify-center gap-2 px-2.5 pt-3">
        <button
          onClick={() => setMobilePane("chat")}
          className={`px-4 py-1.5 rounded-full border ${
            mobilePane === "chat"
              ? "bg-foreground text-background border-foreground"
              : "bg-background text-foreground border-border"
          }`}
        >
          Chat
        </button>
        <button
          onClick={() => setMobilePane("preview")}
          className={`px-4 py-1.5 rounded-full border ${
            mobilePane === "preview"
              ? "bg-foreground text-background border-foreground"
              : "bg-background text-foreground border-border"
          }`}
        >
          Preview
        </button>
      </div>

      <main className="grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-4 w-full px-2.5 md:px-5 pt-4 pb-5 flex-1 lg:overflow-hidden">
        <section
          className={`order-1 h-[calc(100dvh-220px)] ${
            mobilePane === "chat" ? "block" : "hidden lg:block"
          }`}
        >
          <ChatPanel
            messages={chat.messages}
            isLoadingHistory={chat.isLoadingHistory}
            isSending={chat.isSending}
            chatError={chat.error}
            jobError={jobError}
            buildStatus={buildStatus}
            isPolling={isPolling}
            isTerminal={isTerminal}
            jobProgress={job?.result?.progress ?? null}
            jobStatusMessage={job?.result?.statusMessage ?? null}
            // keysMissing comes from the DB-persisted app build-status, NOT
            // from the live `buildStatus` (which fluctuates during a fresh
            // job's processing/completed cycle). `initialBuildStatus` is
            // "preview_ready" when the app is running on platform keys; it
            // stays that way until the creator saves their own keys and
            // triggers a redeploy that flips the row to "live".
            //
            // We also AND with `!hasSavedKeys` so the banner disappears
            // immediately after a successful save, even though the backend
            // webhook hasn't yet flipped the DB enum to "live" (the redeploy
            // → webhook → DB lag is 60-90s). Without this, the chat banner
            // briefly reappears once the side-panel success screen closes.
            keysMissing={initialBuildStatus === "preview_ready" && !hasSavedKeys}
            // keysGlow fires when the most recent generation surfaced one
            // or more newly-required API keys the creator hasn't added
            // yet — see the diff effect above. Clears when the user opens
            // the panel (consumed the signal) or saves successfully.
            keysGlow={glowingEnvVars.size > 0}
            // Opens the side-panel keys editor. Clearing the glow on open
            // is intentional: the user has now seen the call-to-action;
            // they're either going to act on it or close the panel and
            // the steady banner remains as the persistent reminder.
            onOpenKeysPanel={() => {
              setIsKeysPanelOpen(true);
              setGlowingEnvVars(new Set());
            }}
            onSend={async (text, attachments) => {
              // The build experience IS a follow-up surface — the project
              // is already deployed. Route through PATCH /generate (which
              // creates an isFollowUp:true job) instead of POST /chat
              // (which runs the new-project intent classifier and rejects
              // edits like "remove this line" with the patronizing
              // "I'm designed to analyze NEW Web3 apps" reply).
              const result = await chat.sendFollowUp(text, attachments);
              if (result.jobId) setActiveJobId(result.jobId);
            }}
          />
        </section>

        <section
          className={`order-2 h-[calc(100dvh-220px)] ${
            mobilePane === "preview" ? "block" : "hidden lg:block"
          }`}
        >
          <PreviewPanel
            previewUrl={livePreviewUrl}
            isBuilding={isPolling && !isTerminal}
            buildStatus={buildStatus}
          />
        </section>
      </main>

      {/* Keys side panel — slides in from the right when the chat banner
          is clicked. Stays mounted but invisible when closed (so an
          in-progress save isn't unmounted accidentally by the parent
          re-rendering). The component handles its own open=false → no-op
          render. */}
      <AppKeysSidePanel
        open={isKeysPanelOpen}
        onClose={() => setIsKeysPanelOpen(false)}
        tokenAddress={tokenAddress}
        appId={appId}
        minidevProjectId={minidevProjectId}
        glowingEnvVars={glowingEnvVars}
        onSaveSuccess={() => {
          // Successful save → keys are no longer missing. Clear the glow
          // set and flip the local hasSavedKeys flag so the chat banner +
          // Continue Building dot drop out immediately (without waiting for
          // the backend webhook to flip the DB enum, which can take 60-90s
          // after the redeploy completes). The router.refresh() below pulls
          // a fresh server payload so initialBuildStatus also updates once
          // the DB does catch up.
          setGlowingEnvVars(new Set());
          setHasSavedKeys(true);
          router.refresh();
        }}
      />
    </>
  );
}
