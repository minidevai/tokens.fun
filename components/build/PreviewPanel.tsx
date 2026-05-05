"use client";

import { useEffect, useState } from "react";
import { FaCircleNotch } from "react-icons/fa";

/**
 * Preview pane: render the generated app in an iframe with a status overlay
 * during builds. Mirrors the `AppPreview` flow on the token page but stays
 * focused on the build session — no Go Live routing here, that lives on
 * /app/[appId]/go-live.
 *
 * iframe key flips on previewUrl change so a new vercelUrl from a fresh
 * job swaps content cleanly without leaving the old app loaded.
 */

export default function PreviewPanel({
  previewUrl,
  isBuilding,
  buildStatus,
}: {
  previewUrl: string | null;
  isBuilding: boolean;
  buildStatus: string | null;
}) {
  const [iframeLoading, setIframeLoading] = useState(true);

  useEffect(() => {
    setIframeLoading(true);
  }, [previewUrl]);

  if (!previewUrl) {
    return (
      <div className="h-full min-h-[400px] flex items-center justify-center bg-background border border-border rounded-2xl">
        <div className="text-center px-6">
          <FaCircleNotch className="animate-spin text-3xl text-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-foreground/70">
            {isBuilding
              ? buildStatus
                ? `Building — ${buildStatus}`
                : "Building your app…"
              : "Send a message to start building."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-[400px] relative bg-background border border-border rounded-2xl overflow-hidden">
      {/* Build banner over the iframe while a job is in flight. The iframe
          underneath stays loaded so the user sees the current preview as
          edits land. */}
      {isBuilding ? (
        <div className="absolute top-3 left-3 right-3 z-10 px-3 py-2 bg-foreground/90 text-background text-xs rounded-full flex items-center gap-2 backdrop-blur-sm">
          <FaCircleNotch className="animate-spin" />
          <span className="truncate">{buildStatus || "Building…"}</span>
        </div>
      ) : null}

      {iframeLoading ? (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-0">
          <FaCircleNotch className="animate-spin text-3xl text-foreground/40" />
        </div>
      ) : null}

      <iframe
        key={previewUrl}
        src={previewUrl}
        className="w-full h-full border-0"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
        onLoad={() => setIframeLoading(false)}
        title="App preview"
      />
    </div>
  );
}
