"use client";

import { useState } from "react";
import Image from "next/image";
import type { ChatMessage } from "@/hooks/useMinidevChat";

/**
 * Single chat message — user (right-aligned, primary bg) vs ai (left-aligned,
 * background bg). Image attachments render as small thumbnails with a
 * click-to-zoom modal, matching the pattern minidev-web ships.
 */

export default function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  const [zoomed, setZoomed] = useState<string | null>(null);

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"} mb-3`}>
      <div
        className={[
          "max-w-[85%] rounded-2xl px-4 py-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed",
          isUser
            ? "bg-foreground text-background rounded-br-md"
            : "bg-background border border-border text-foreground rounded-bl-md",
        ].join(" ")}
      >
        {message.attachments && message.attachments.length > 0 ? (
          <div className="flex flex-wrap gap-2 mb-2">
            {message.attachments.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => setZoomed(url)}
                className="block w-20 h-20 rounded-lg overflow-hidden bg-foreground/10 border border-border-hover hover:border-foreground/40"
              >
                <Image
                  src={url}
                  alt="attachment"
                  width={80}
                  height={80}
                  className="w-full h-full object-cover"
                  unoptimized
                />
              </button>
            ))}
          </div>
        ) : null}
        {message.content}
      </div>

      {zoomed ? (
        <div
          onClick={() => setZoomed(null)}
          className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
        >
          {/* Click-out zooms close */}
          <Image
            src={zoomed}
            alt="attachment full"
            width={1024}
            height={1024}
            className="max-w-full max-h-full object-contain rounded-lg"
            unoptimized
          />
        </div>
      ) : null}
    </div>
  );
}
