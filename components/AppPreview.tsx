"use client";

import { useState, useEffect } from "react";
import AppPreviewLogs from "./AppPreviewLogs";
import { Safari } from "./ui/safari";

interface AppPreviewProps {
  url: string;
  contractAddress: string;
  minidevIdeaId?: string;
  volume24h: number;
}

export default function AppPreview({
  url,
  contractAddress,
  minidevIdeaId,
  volume24h,
}: AppPreviewProps) {
  const [finalUrl, setFinalUrl] = useState(url || "");
  const [previewUrl, setPreviewUrl] = useState("");
  const [isCompleted, setIsCompleted] = useState(!!url);
  const [setupUrl, setSetupUrl] = useState("");

  const activeUrl = finalUrl || previewUrl;

  useEffect(() => {
    // Already have the final URL — nothing to poll for
    if (finalUrl) return;

    // Only poll for minidev builds — external tokens with no URL are handled by TokenViewSection
    if (!minidevIdeaId) return;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/build-status?contractAddress=${contractAddress}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const data = await res.json();

        console.log("[AppPreview] build-status poll:", JSON.stringify(data));

        // Normalize: minidev returns `buildStatus`, our route normalises to `status`
        const status: string | undefined = data.status ?? data.buildStatus;

        if (status === "completed" && data.appUrl) {
          setIsCompleted(true);
          setFinalUrl(data.appUrl);
          setPreviewUrl("");
          return;
        }

        if (data.previewUrl && !previewUrl) {
          setPreviewUrl(data.previewUrl);
        }

        if (data.setupUrl && !setupUrl) {
          setSetupUrl(data.setupUrl);
        }
      } catch (err) {
        console.error("[AppPreview] poll error:", err);
      }
    };

    poll();
    const interval = setInterval(poll, 8000);
    return () => clearInterval(interval);
  }, [contractAddress, minidevIdeaId, finalUrl]);

  return (
    <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden flex items-center justify-center bg-bg/50">
      <div className="w-full max-w-5xl">
        {activeUrl ? (
          <Safari url={activeUrl} className="w-full mt-5">
            <div className="relative w-full h-full bg-white dark:bg-zinc-950">
              <iframe
                id="app-preview"
                title="App Preview"
                src={activeUrl}
                className="w-full h-full border-none"
                sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
              />
            </div>
          </Safari>
        ) : (
          <div className="flex items-center justify-center h-full w-full bg-bg">
            <AppPreviewLogs
              volume24h={volume24h}
              isCompleted={isCompleted}
              hasPreview={!!previewUrl}
              setupUrl={setupUrl}
            />
          </div>
        )}
      </div>
    </div>
  );
}
