"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";

/**
 * Long-poll a single generation job for an app's chat-style build session.
 *
 * Calls GET /api/minidev/apps/[appId]/jobs/[jobId]/poll on a loop. Each call
 * blocks server-side up to 30s; on response we update state and re-poll
 * unless the status is terminal (completed/failed/done).
 *
 * Persists the active jobId in localStorage so a tab refresh resumes
 * polling without losing the build session. Key is per-appId so multiple
 * apps in flight don't collide.
 *
 * Lifecycle:
 *   - enabled=false (no jobId) → idle, no polling
 *   - jobId set                → poll until terminal, then stop
 *   - component unmount        → cancellation flag flips; in-flight fetch
 *                                resolves but its result is dropped
 *
 * Network/transient failures: backoff 2s → 5s → 10s, retry indefinitely
 * until cancelled. Surface error in returned state so UI can show a
 * "Connection lost — retrying" affordance.
 */

export type JobSnapshot = {
  id: string;
  status: "pending" | "processing" | "completed" | "failed" | "done" | string;
  projectId?: string;
  createdAt?: string;
  startedAt?: string | null;
  completedAt?: string | null;
  error?: string | null;
  result?: {
    projectId?: string;
    previewUrl?: string;
    statusMessage?: string;
    progress?: number;
    files?: number;
    changedFiles?: string[];
    vercelUrl?: string;
  } | null;
};

const TERMINAL_STATUSES = new Set(["completed", "failed", "done"]);

function storageKey(appId: string) {
  return `minidev:active-job:${appId}`;
}

export function getStoredJobId(appId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(storageKey(appId));
  } catch {
    return null;
  }
}

export function setStoredJobId(appId: string, jobId: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (jobId) window.localStorage.setItem(storageKey(appId), jobId);
    else window.localStorage.removeItem(storageKey(appId));
  } catch {
    // localStorage can throw in private mode / quota — non-fatal.
  }
}

export type UseMinidevJobOptions = {
  appId: string;
  jobId: string | null;
  /** Disable polling (e.g. while not authenticated). Default true. */
  enabled?: boolean;
};

export function useMinidevJob({ appId, jobId, enabled = true }: UseMinidevJobOptions) {
  const { getAccessToken } = usePrivy();
  const [job, setJob] = useState<JobSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    setError(null);

    if (!enabled || !appId || !jobId) {
      setIsPolling(false);
      return;
    }

    setIsPolling(true);
    let backoffMs = 2000;

    const loop = async () => {
      while (!cancelledRef.current) {
        try {
          const token = await getAccessToken();
          if (!token) {
            // Privy hasn't restored yet — wait briefly and retry.
            await sleep(1500);
            continue;
          }

          const res = await fetch(
            `/api/minidev/apps/${appId}/jobs/${jobId}/poll?timeout=30000`,
            {
              method: "GET",
              headers: { authorization: `Bearer ${token}` },
              cache: "no-store",
            },
          );

          if (cancelledRef.current) return;

          if (!res.ok) {
            // 401/403/404 are terminal — stop polling. 5xx are transient.
            if (res.status === 404 || res.status === 403 || res.status === 401) {
              setError(`Job lookup failed: HTTP ${res.status}`);
              // Clear the stored jobId so a page refresh doesn't immediately
              // re-poll the same dead id and re-trigger the same 404. Without
              // this, the build page enters a permanent broken state on
              // every visit until the user manually clears localStorage.
              setStoredJobId(appId, null);
              break;
            }
            setError(`HTTP ${res.status}`);
            await sleep(Math.min(backoffMs, 10000));
            backoffMs = Math.min(backoffMs * 2, 10000);
            continue;
          }

          backoffMs = 2000;
          const data: JobSnapshot = await res.json();
          if (cancelledRef.current) return;
          setJob(data);
          setError(null);

          if (TERMINAL_STATUSES.has(data.status)) {
            // Once terminal, drop the localStorage tracker so a refresh
            // doesn't keep re-polling a finished job.
            setStoredJobId(appId, null);
            break;
          }
        } catch (e) {
          if (cancelledRef.current) return;
          setError(e instanceof Error ? e.message : String(e));
          await sleep(Math.min(backoffMs, 10000));
          backoffMs = Math.min(backoffMs * 2, 10000);
        }
      }
      setIsPolling(false);
    };

    void loop();

    return () => {
      cancelledRef.current = true;
    };
  }, [appId, jobId, enabled, getAccessToken]);

  /** Reset state — useful when starting a fresh job for the same app. */
  const reset = useCallback(() => {
    setJob(null);
    setError(null);
  }, []);

  return {
    job,
    error,
    isPolling,
    isTerminal: job ? TERMINAL_STATUSES.has(job.status) : false,
    reset,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
