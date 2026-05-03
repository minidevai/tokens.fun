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
  /** Local-only: attachments echoed back to the UI. Server doesn't store
   * attachment URLs alongside the message body in v1. */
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

  // Load history on mount / appId change.
  useEffect(() => {
    cancelledRef.current = false;
    if (!enabled || !appId) return;
    setIsLoadingHistory(true);
    setError(null);

    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) {
          if (!cancelledRef.current) setIsLoadingHistory(false);
          return;
        }
        const res = await fetch(`/api/minidev/apps/${appId}/messages`, {
          headers: { authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (cancelledRef.current) return;

        if (!res.ok) {
          // 404 = legacy app or wrong app — don't crash, just empty history.
          if (res.status === 404) {
            setMessages([]);
          } else {
            setError(`Failed to load chat: HTTP ${res.status}`);
          }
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
          })),
        );
      } catch (e) {
        if (cancelledRef.current) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelledRef.current) setIsLoadingHistory(false);
      }
    })();

    return () => {
      cancelledRef.current = true;
    };
  }, [appId, enabled, getAccessToken]);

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
          const body = await res.text();
          throw new Error(`Generate failed: HTTP ${res.status} ${body.slice(0, 200)}`);
        }

        const data = await res.json();
        return { jobId: data.jobId };
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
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
  };
}
