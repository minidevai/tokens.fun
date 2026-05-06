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
}: BuildExperienceClientProps) {
  const router = useRouter();
  const { ready, authenticated, user } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase() ?? null;

  const [activeJobId, setActiveJobIdState] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"chat" | "preview">("chat");
  const sessionId = useMemo(() => getOrCreateSessionId(appId), [appId]);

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

  const buildStatus =
    job?.status ||
    job?.result?.statusMessage ||
    initialBuildStatus ||
    null;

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
    </>
  );
}
