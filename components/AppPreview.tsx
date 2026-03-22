"use client";

import { useState, useEffect } from "react";
import AppPreviewLogs from "./AppPreviewLogs";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1"
);

interface AppPreviewProps {
  url: string;
  contractAddress: string;
  minidevIdeaId?: string;
  volume24h: number;
}

export default function AppPreview({ url, contractAddress, volume24h }: AppPreviewProps) {
  const [finalUrl, setFinalUrl] = useState(url || "");
  const [previewUrl, setPreviewUrl] = useState("");
  const [isCompleted, setIsCompleted] = useState(!!url);
  const [setupUrl, setSetupUrl] = useState("");

  const volumeMet = volume24h >= VOLUME_THRESHOLD;
  const activeUrl = finalUrl || previewUrl;
  const isPreviewOnly = !!previewUrl && !finalUrl;

  useEffect(() => {
    // Once we have the final URL, stop polling
    if (finalUrl || !volumeMet) return;

    const poll = async () => {
      try {
        const res = await fetch(`/api/app-status?contractAddress=${contractAddress}`);
        const data = await res.json();

        if (data.previewUrl && !previewUrl) {
          setPreviewUrl(data.previewUrl);
        }

        if (data.setupUrl && !setupUrl) {
          setSetupUrl(data.setupUrl);
        }

        if (data.status === "completed" && data.appUrl) {
          setIsCompleted(true);
          setTimeout(() => {
            setFinalUrl(data.appUrl);
            setPreviewUrl("");
          }, 1500);
        }
      } catch (err) {
        console.error("[AppPreview] poll error:", err);
      }
    };

    poll();
    const interval = setInterval(poll, 8000);
    return () => clearInterval(interval);
  }, [contractAddress, finalUrl, previewUrl, volumeMet]);

  return (
    <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden">
      {activeUrl ? (
        <div className="relative w-full h-full">
          <iframe
            id="app-preview"
            title="App Preview"
            src={activeUrl}
            className="w-full h-[65vh] lg:h-full rounded-2xl"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
          />
          {isPreviewOnly && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/70 text-white text-xs font-medium px-3 py-1.5 rounded-full backdrop-blur-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
              Preview Live — Final deployment in progress
            </div>
          )}
          {!isPreviewOnly && isCompleted && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/70 text-white text-xs font-medium px-3 py-1.5 rounded-full backdrop-blur-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
              Live
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center h-full">
          <AppPreviewLogs
            volume24h={volume24h}
            isCompleted={isCompleted}
            hasPreview={!!previewUrl}
            setupUrl={setupUrl}
          />
        </div>
      )}
    </div>
  );
}
