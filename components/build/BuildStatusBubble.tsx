"use client";

import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";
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

  const failed = status === "failed";
  const done = status === "completed" || status === "done";

  let label: string;
  let Icon = FaCircleNotch;
  let spin = true;
  let tone = "text-foreground/70 border-border";

  if (failed) {
    label = error || "Build failed";
    Icon = FaTriangleExclamation;
    spin = false;
    tone = "text-red-500 border-red-500/30";
  } else if (done) {
    label = "Ready.";
    Icon = FaCheckCircle;
    spin = false;
    tone = "text-foreground/70 border-border";
  } else if (message) {
    label = message;
  } else if (status === "processing") {
    label = "Building…";
  } else if (status === "pending") {
    label = "Queued…";
  } else {
    label = "Working on it…";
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
