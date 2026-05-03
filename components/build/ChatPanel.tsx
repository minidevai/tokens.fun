"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePrivy } from "@privy-io/react-auth";
import { IoSend } from "react-icons/io5";
import { ImAttachment } from "react-icons/im";
import { IoClose } from "react-icons/io5";
import type { ChatMessage } from "@/hooks/useMinidevChat";
import MessageBubble from "./MessageBubble";
import BuildStatusBubble from "./BuildStatusBubble";

/**
 * Chat panel: scrollable history above, composer below. Composer supports
 * up to 2 image attachments at a time (matches minidev-web's recently-shipped
 * cap), 5MB each. Send disables while in flight.
 */

const MAX_ATTACHMENTS = 2;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export default function ChatPanel({
  messages,
  isLoadingHistory,
  isSending,
  chatError,
  jobError,
  buildStatus,
  jobStatusMessage,
  jobProgress,
  isPolling,
  isTerminal,
  onSend,
}: {
  messages: ChatMessage[];
  isLoadingHistory: boolean;
  isSending: boolean;
  chatError: string | null;
  jobError: string | null;
  buildStatus: string | null;
  jobStatusMessage: string | null;
  jobProgress: number | null;
  isPolling: boolean;
  isTerminal: boolean;
  onSend: (text: string, attachments: string[]) => Promise<void>;
}) {
  const { getAccessToken } = usePrivy();
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages or status changes.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, buildStatus, isPolling]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setUploadError(`Max ${MAX_ATTACHMENTS} attachments per message.`);
      return;
    }
    const toUpload = Array.from(files).slice(0, remaining);

    for (const file of toUpload) {
      if (file.size > MAX_IMAGE_BYTES) {
        setUploadError(`${file.name} exceeds 5MB.`);
        continue;
      }
      try {
        setIsUploading(true);
        const token = await getAccessToken();
        if (!token) throw new Error("Not authenticated");
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/upload-image", {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Upload failed: ${res.status} ${body.slice(0, 120)}`);
        }
        const data = await res.json();
        const url: string | undefined = data.url ?? data.imageUrl ?? data.ipfsUrl;
        if (!url) throw new Error("Upload returned no URL");
        setAttachments((prev) => [...prev, url]);
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : String(e));
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!text && attachments.length === 0) return;
    if (isSending || isUploading) return;
    try {
      await onSend(text, attachments);
      setDraft("");
      setAttachments([]);
    } catch {
      // error surfaces via chatError prop
    }
  };

  return (
    <div className="flex flex-col h-full bg-background border border-border rounded-2xl overflow-hidden">
      {/* History */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 min-h-[400px]">
        {isLoadingHistory ? (
          <p className="text-sm text-foreground/50">Loading conversation…</p>
        ) : messages.length === 0 ? (
          <div className="text-center text-foreground/50 py-12">
            <p className="text-sm">Start the conversation.</p>
            <p className="text-xs mt-1">
              Tell the AI what to change, fix, or add.
            </p>
          </div>
        ) : (
          messages.map((m) => <MessageBubble key={m.id} message={m} />)
        )}

        <BuildStatusBubble
          status={buildStatus}
          message={jobStatusMessage}
          progress={jobProgress}
          isPolling={isPolling}
          isTerminal={isTerminal}
          error={jobError}
        />

        {chatError ? (
          <div className="text-xs text-red-500 mt-2">{chatError}</div>
        ) : null}
      </div>

      {/* Composer */}
      <div className="border-t border-border p-3">
        {attachments.length > 0 ? (
          <div className="flex gap-2 mb-2">
            {attachments.map((url) => (
              <div key={url} className="relative w-14 h-14 rounded-md overflow-hidden border border-border">
                <Image
                  src={url}
                  alt="attached"
                  width={56}
                  height={56}
                  className="w-full h-full object-cover"
                  unoptimized
                />
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((u) => u !== url))
                  }
                  className="absolute -top-1 -right-1 bg-foreground text-background rounded-full w-4 h-4 flex items-center justify-center text-xs"
                >
                  <IoClose />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {uploadError ? (
          <div className="text-xs text-red-500 mb-2">{uploadError}</div>
        ) : null}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading || attachments.length >= MAX_ATTACHMENTS}
            className="shrink-0 w-9 h-9 rounded-full border border-border bg-background hover:border-border-hover flex items-center justify-center text-foreground/70 disabled:opacity-40"
            aria-label="Attach image"
          >
            <ImAttachment />
          </button>

          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Describe a change or attach a screenshot…"
            rows={1}
            className="flex-1 resize-none bg-background border border-border rounded-2xl px-3 py-2 text-sm text-foreground focus:outline-none focus:border-foreground/40 max-h-32"
            style={{ minHeight: "36px" }}
            disabled={isSending}
          />

          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isSending || isUploading || (!draft.trim() && attachments.length === 0)}
            className="shrink-0 w-9 h-9 rounded-full bg-foreground text-background flex items-center justify-center disabled:opacity-40"
            aria-label="Send"
          >
            <IoSend />
          </button>
        </div>
      </div>
    </div>
  );
}
