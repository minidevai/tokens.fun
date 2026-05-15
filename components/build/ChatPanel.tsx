"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { IoSend, IoClose, IoKeyOutline, IoChevronForward } from "react-icons/io5";
import { ImAttachment } from "react-icons/im";
import { FaCircleNotch } from "react-icons/fa";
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
  keysMissing = false,
  keysGlow = false,
  onOpenKeysPanel,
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
  /** True when the app is in preview-mode (platform keys); creator hasn't added their own keys yet. */
  keysMissing?: boolean;
  /** Pulse/glow the banner to draw attention — set when a generation requires a NEW key the creator hasn't added yet. */
  keysGlow?: boolean;
  /** Click handler for the banner — parent renders the side-panel keys editor. Optional so the panel can be wired up in a follow-up PR without breaking this component. */
  onOpenKeysPanel?: () => void;
}) {
  const { getAccessToken } = usePrivy();
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Auto-scroll to bottom on new messages or status changes.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, buildStatus, isPolling]);

  // Auto-grow the composer textarea so multi-line drafts don't get clipped.
  // useLayoutEffect avoids a one-frame flicker between content change and
  // resize. We reset to 'auto' first so the next scrollHeight measurement
  // reflects the SHRUNK content size when the user deletes lines.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(el.scrollHeight, 180); // cap ~6 lines
    el.style.height = `${next}px`;
  }, [draft]);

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
    // Clear the composer optimistically so the user gets immediate
    // feedback that their message went out. If the send fails (credits,
    // network, server), restore the draft + attachments so they can
    // retry without retyping. The chatError prop surfaces the reason.
    const sentText = text;
    const sentAttachments = attachments;
    setDraft("");
    setAttachments([]);
    try {
      await onSend(sentText, sentAttachments);
    } catch {
      setDraft(sentText);
      setAttachments(sentAttachments);
    }
  };

  return (
    <div className="flex flex-col h-full bg-background border border-border rounded-2xl overflow-hidden">
      {/* History — `flex-1 min-h-0` is the standard incantation that lets a
          flex child actually scroll instead of pushing siblings off-screen.
          Without min-h-0 the child defaults to min-height:auto (content size),
          so overflow-y-auto silently does nothing once history grows tall. */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-4">
        {isLoadingHistory ? (
          // Skeleton chat bubbles — alternates left/right to suggest a real
          // conversation shape. Subtle pulse + staggered widths so the eye
          // reads it as "loading content" not "empty page". Pure CSS, no
          // extra deps. Stops at 4 rows; if history is longer the real
          // bubbles will fill in on top of the empty space below.
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading conversation">
            {[
              { side: "right", width: "w-[55%]" },
              { side: "left", width: "w-[78%]" },
              { side: "right", width: "w-[42%]" },
              { side: "left", width: "w-[68%]" },
            ].map((row, i) => (
              <div
                key={i}
                className={`flex ${row.side === "right" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`${row.width} max-w-[80%] rounded-2xl px-4 py-3 ${
                    row.side === "right"
                      ? "bg-foreground/[0.06]"
                      : "bg-foreground/[0.04] border border-border/40"
                  } animate-pulse`}
                  style={{ animationDelay: `${i * 120}ms` }}
                >
                  <div className="h-2.5 rounded bg-foreground/10" />
                  <div
                    className="mt-2 h-2.5 rounded bg-foreground/10"
                    style={{ width: i % 2 === 0 ? "70%" : "85%" }}
                  />
                </div>
              </div>
            ))}
          </div>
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

      {/* "Set your API keys" banner — sits between the chat history and the
          composer. Visible whenever `keysMissing` is true (app is running on
          platform keys). Clicking opens the side-panel editor. The `keysGlow`
          prop swaps to an alternate copy when the parent has detected that a
          NEW required key was surfaced by the latest generation (e.g. "now
          also add CryptoPanic" → CryptoPanic key missing → glow + new copy). */}
      {keysMissing ? (
        <button
          type="button"
          onClick={() => onOpenKeysPanel?.()}
          aria-label="Open API keys editor"
          className={`group mx-3 mb-2 mt-1 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/[0.09] to-amber-500/[0.04] px-3 py-2.5 text-left shadow-sm shadow-amber-500/5 cursor-pointer transition-colors hover:bg-amber-500/[0.08] ${
            keysGlow ? "ring-2 ring-amber-400/50 ring-offset-1 ring-offset-background" : ""
          }`}
        >
          <span className="relative mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-amber-500/15 ring-1 ring-amber-500/20">
            <IoKeyOutline className="text-amber-600 dark:text-amber-400 text-[15px]" />
            {keysGlow ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500 ring-2 ring-background" />
              </span>
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold leading-tight text-foreground">
              Set your API keys
            </span>
            <span className="mt-1 block text-[11px] leading-snug text-foreground/55">
              {keysGlow
                ? "A new service needs its own key — add it to keep your app running."
                : "Currently using platform keys. Add yours to deploy under your own credentials."}
            </span>
          </span>
          <IoChevronForward className="mt-1.5 flex-shrink-0 text-[13px] text-foreground/30 transition-all group-hover:translate-x-0.5 group-hover:text-amber-600 dark:group-hover:text-amber-400" />
        </button>
      ) : null}

      {/* Composer — flex-shrink-0 pins it at the bottom of the panel so a
          long history (or a tall multi-line draft) can't push it off-screen. */}
      <div className="border-t border-border p-3 flex-shrink-0">
        {attachments.length > 0 || isUploading ? (
          <div className="flex gap-2 mb-2 flex-wrap">
            {/* Upload-in-progress placeholder: pinned ahead of any
                already-uploaded thumbnails so the user sees activity the
                instant they pick a file. Without this they were staring at
                an empty composer wondering if the upload took. */}
            {isUploading ? (
              <div className="relative w-16 h-16 rounded-lg overflow-hidden border border-border bg-background/40 flex items-center justify-center">
                <FaCircleNotch className="w-5 h-5 animate-spin text-foreground/60" />
                <span className="absolute bottom-1 left-1 right-1 text-[9px] text-foreground/60 text-center leading-tight">
                  uploading…
                </span>
              </div>
            ) : null}
            {attachments.map((url) => (
              <div
                key={url}
                className="relative group w-16 h-16 rounded-lg overflow-hidden border border-border bg-background/40"
              >
                {/* Plain <img> avoids next/image remote-pattern config (the
                    upload returns whatever URL the storage backend gives us
                    — could be cloudinary, ipfs, etc. — which would 404 or
                    silently render blank through next/image without an
                    explicit images.remotePatterns entry). */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt="attached screenshot"
                  className="w-full h-full object-cover cursor-zoom-in"
                  onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
                  onError={(e) => {
                    // If the image truly failed to load, surface the URL
                    // as text so the user isn't staring at a blank square
                    // wondering what they uploaded.
                    const img = e.currentTarget;
                    img.style.display = "none";
                    const parent = img.parentElement;
                    if (parent && !parent.querySelector(".upload-broken")) {
                      const span = document.createElement("span");
                      span.className =
                        "upload-broken absolute inset-0 flex items-center justify-center text-[9px] text-red-500 px-1 text-center leading-tight";
                      span.textContent = "image failed to load";
                      parent.appendChild(span);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((u) => u !== url))
                  }
                  className="absolute top-1 right-1 bg-foreground/90 text-background rounded-full w-5 h-5 flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity hover:bg-foreground"
                  aria-label="Remove attachment"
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
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            onPaste={(e) => {
              // Pull image files out of the clipboard (Cmd-V on a screenshot,
              // drag-drop into a copy buffer, etc.). DataTransferItemList
              // includes string fields too — filter to kind==='file' before
              // building the FileList equivalent. If no images, fall through
              // to the default text-paste behavior.
              const items = e.clipboardData?.items;
              if (!items || items.length === 0) return;
              const files: File[] = [];
              for (let i = 0; i < items.length; i++) {
                const it = items[i];
                if (it.kind === "file" && it.type.startsWith("image/")) {
                  const f = it.getAsFile();
                  if (f) files.push(f);
                }
              }
              if (files.length === 0) return;
              e.preventDefault();
              const dt = new DataTransfer();
              for (const f of files) dt.items.add(f);
              void handleFiles(dt.files);
            }}
            placeholder="Describe a change or attach a screenshot…"
            rows={2}
            className="flex-1 resize-none bg-background border border-border rounded-2xl px-3 py-2.5 text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:border-foreground/40 leading-relaxed overflow-y-auto"
            style={{ minHeight: "60px", maxHeight: "180px" }}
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
