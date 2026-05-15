"use client";

import { FaCircleNotch } from "react-icons/fa";
import { FaTriangleExclamation } from "react-icons/fa6";

/**
 * Live status chip rendered inside the chat panel while a job is in flight.
 * Mirrors AppPreviewLogs' message palette in spirit but stays inline with
 * the chat scroll so the user sees activity right where they sent the msg.
 */

export default function BuildStatusBubble({
  status,
  message,
  progress,
  isPolling,
  isTerminal,
  error,
}: {
  status: string | null;
  message: string | null;
  progress: number | null;
  isPolling: boolean;
  isTerminal: boolean;
  error: string | null;
}) {
  if (!status && !isPolling && !error) return null;
  // Once the parent considers this job terminal AND it didn't fail, hide
  // the bubble entirely. The chat already shows the AI's "ready" message;
  // a persistent chip alongside it is noise.
  //
  // We trust the parent's `isTerminal` flag here rather than hardcoding
  // a status-string match — the bug we just hit: when the backend writes
  // a terminal status that ISN'T literally "completed" or "done" (e.g.
  // a fresh statusMessage string flowing through `job.result.statusMessage`
  // → `buildStatus`), the old `status === "completed" || "done"` check
  // missed it and the bubble persisted forever with "Working on it…"
  // showing AFTER the AI had already replied "Done!". `isTerminal` is
  // computed upstream from useMinidevJob's TERMINAL_STATUSES set and
  // reflects the canonical "job is over" state.
  //
  // Failed terminal states keep the bubble visible — the user needs to
  // act on those. Same for lookupFailed (status null + error set).
  if (isTerminal && status !== "failed" && !error) {
    return null;
  }

  const failed = status === "failed";
  // Polling stopped + no status + error set: the job poll bailed out (most
  // commonly a 404 from a stale localStorage jobId pointing at a job that
  // was deleted). Without this branch the bubble fell through to the
  // generic spinner forever — opposite of the truth.
  const lookupFailed = !!error && !status && !isPolling;

  let label: string;
  let Icon = FaCircleNotch;
  let spin = true;
  let tone = "text-foreground/70 border-border";

  if (failed || lookupFailed) {
    label = error || (failed ? "Build failed" : "Lost track of this build");
    Icon = FaTriangleExclamation;
    spin = false;
    tone = "text-red-500 border-red-500/30";
  } else if (message) {
    label = message;
  } else if (status === "processing") {
    label = "Building…";
  } else if (status === "pending") {
    label = "Queued…";
  } else {
    // status null + isPolling true → first poll hasn't returned yet.
    // "Checking status…" is honest about what's happening; the previous
    // generic "Working on it…" implied an active build that wasn't there.
    label = isPolling ? "Checking status…" : "Working on it…";
  }

  return (
    <div
      className={`mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full border bg-background ${tone} text-xs`}
    >
      <Icon className={spin ? "animate-spin" : ""} />
      <span className="truncate max-w-[260px]">{label}</span>
      {progress !== null && progress > 0 && progress < 100 && !isTerminal ? (
        <span className="text-foreground/50">{Math.round(progress)}%</span>
      ) : null}
    </div>
  );
}
