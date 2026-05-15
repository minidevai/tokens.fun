"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";

/**
 * Manage chat history + outgoing messages for an app's build session.
 *
 * On mount: GET /api/minidev/apps/[appId]/messages → load full history.
 * sendMessage: POST /api/minidev/apps/[appId]/chat → optimistic user
 *   bubble, await response, append AI reply, return jobId if the chat
 *   triggered a build pass.
 * sendFollowUp: PATCH /api/minidev/apps/[appId]/generate → directly
 *   trigger a follow-up generation pass (when the user explicitly hits
 *   "regenerate" or similar UI). Same return shape — jobId to poll.
 *
 * Persistence: the backend persists every user/AI message to web_messages.
 * On reload we re-fetch via GET /messages, so local state is just a cache.
 */

export type ChatRole = "user" | "ai";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  timestamp: string;
  phase?: string | null;
  changedFiles?: string[] | null;
  /** Image URLs attached to the message. Persisted server-side as
   * chat_messages.attachments (jsonb) so they survive a history reload. */
  attachments?: string[];
};

export type SendMessageResult = {
  jobId?: string;
  shouldTriggerBuild?: boolean;
  phase?: string;
  reply?: string;
};

export type UseMinidevChatOptions = {
  appId: string;
  /** Stable session id per app — used by the backend to thread messages. */
  sessionId: string;
  enabled?: boolean;
};

export function useMinidevChat({ appId, sessionId, enabled = true }: UseMinidevChatOptions) {
  const { getAccessToken } = usePrivy();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  // Single source of truth for fetching chat history. Used both on mount
  // and on demand (e.g. after a follow-up job completes — the AI summary
  // was just saved server-side and we need to pull it in).
  //
  // Codex P2: every state-write checks `cancelledRef` so a slow response
  // for a previous appId can't overwrite the current app's chat after
  // navigation. Without this guard, navigating App A → App B while App A's
  // /messages request is in flight would clobber B's freshly-loaded chat.
  const loadHistory = useCallback(async () => {
    if (!enabled || !appId) return;
    if (!cancelledRef.current) setError(null);
    try {
      // 401-on-first-call is a common Privy race: the cached access token is
      // expired but Privy hasn't auto-refreshed yet (clock skew, key rotation,
      // tab waking from sleep). Force-refresh once and retry before surfacing
      // an error — the user just sees a brief loading state instead of a
      // scary "HTTP 401" toast.
      let token = await getAccessToken();
      if (cancelledRef.current) return;
      if (!token) return;
      let res = await fetch(`/api/minidev/apps/${appId}/messages`, {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (cancelledRef.current) return;

      if (res.status === 401) {
        // Small backoff so Privy's internal refresh has a chance to land,
        // then ask for a fresh token. getAccessToken() goes through the
        // refresh path when the cached token is rejected upstream.
        await new Promise((r) => setTimeout(r, 200));
        if (cancelledRef.current) return;
        token = await getAccessToken();
        if (cancelledRef.current) return;
        if (token) {
          res = await fetch(`/api/minidev/apps/${appId}/messages`, {
            headers: { authorization: `Bearer ${token}` },
            cache: "no-store",
          });
          if (cancelledRef.current) return;
        }
      }

      if (!res.ok) {
        if (res.status === 404) setMessages([]);
        else if (res.status === 401)
          setError("Your session expired. Refresh the page to continue.");
        else setError(`Failed to load chat: HTTP ${res.status}`);
        return;
      }
      const data = (await res.json()) as { messages: any[] };
      if (cancelledRef.current) return;
      setMessages(
        (data.messages ?? []).map((m: any) => ({
          id: m.id,
          role: m.role === "ai" ? "ai" : "user",
          content: m.content,
          timestamp: m.timestamp,
          phase: m.phase ?? null,
          changedFiles: Array.isArray(m.changedFiles) ? m.changedFiles : null,
          attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
        })),
      );
    } catch (e) {
      if (cancelledRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [appId, enabled, getAccessToken]);

  // Load history on mount / appId change.
  useEffect(() => {
    cancelledRef.current = false;
    if (!enabled || !appId) return;
    setIsLoadingHistory(true);
    void loadHistory().finally(() => {
      if (!cancelledRef.current) setIsLoadingHistory(false);
    });
    return () => {
      cancelledRef.current = true;
    };
  }, [appId, enabled, loadHistory]);

  const sendMessage = useCallback(
    async (text: string, attachments: string[] = []): Promise<SendMessageResult> => {
      if (!text.trim()) return {};
      setIsSending(true);
      setError(null);

      // Optimistic user bubble — replaced when history reloads or fine as-is.
      const optimisticId = `local-${Date.now()}`;
      const optimistic: ChatMessage = {
        id: optimisticId,
        role: "user",
        content: text,
        timestamp: new Date().toISOString(),
        attachments: attachments.length > 0 ? attachments : undefined,
      };
      setMessages((prev) => [...prev, optimistic]);

      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Not authenticated");

        const res = await fetch(`/api/minidev/apps/${appId}/chat`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            message: text,
            sessionId,
            attachments,
          }),
        });

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Chat failed: HTTP ${res.status} ${body.slice(0, 200)}`);
        }

        const data = await res.json();

        // Server returned the AI's reply — append as a separate message.
        if (data.message) {
          setMessages((prev) => [
            ...prev,
            {
              id: `ai-${Date.now()}`,
              role: "ai",
              content: data.message,
              timestamp: new Date().toISOString(),
              phase: data.phase ?? null,
            },
          ]);
        }

        return {
          jobId: data.jobId,
          shouldTriggerBuild: data.shouldTriggerBuild,
          phase: data.phase,
          reply: data.message,
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        // Roll back the optimistic bubble so the user can retry cleanly.
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        throw e;
      } finally {
        setIsSending(false);
      }
    },
    [appId, sessionId, getAccessToken],
  );

  const sendFollowUp = useCallback(
    async (prompt: string, attachments: string[] = []): Promise<{ jobId?: string }> => {
      if (!prompt.trim()) return {};
      setIsSending(true);
      setError(null);

      // Optimistic user bubble — same shape as sendMessage. Without this
      // the user types, hits send, and watches their text vanish until the
      // backend's persisted copy comes back on the next history reload.
      const optimisticId = `local-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: optimisticId,
          role: "user",
          content: prompt,
          timestamp: new Date().toISOString(),
          attachments: attachments.length > 0 ? attachments : undefined,
        },
      ]);

      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Not authenticated");

        const res = await fetch(`/api/minidev/apps/${appId}/generate`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            prompt,
            attachments,
          }),
        });

        if (!res.ok) {
          // Parse the body once so we can surface a clean message instead of
          // dumping raw JSON into the chat error pill. 402 is the common one
          // (insufficient credits) — make it human.
          let detail = "";
          try {
            const j = await res.json();
            if (res.status === 402) {
              const cur = j?.currentCredits ?? "0";
              detail = `Out of credits (${cur} available). Top up and try again.`;
            } else if (typeof j?.error === "string") {
              detail = j.error;
            } else {
              detail = `HTTP ${res.status}`;
            }
          } catch {
            detail = `HTTP ${res.status}`;
          }
          throw new Error(detail);
        }

        const data = await res.json();
        return { jobId: data.jobId };
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        // Roll back the optimistic bubble so the user can retry.
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        throw e;
      } finally {
        setIsSending(false);
      }
    },
    [appId, getAccessToken],
  );

  return {
    messages,
    isLoadingHistory,
    isSending,
    error,
    sendMessage,
    sendFollowUp,
    reload: loadHistory,
  };
}
