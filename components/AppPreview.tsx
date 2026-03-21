"use client";

import { useState, useEffect } from "react";
import AppPreviewLogs from "./AppPreviewLogs";

const VOLUME_THRESHOLD = 1.0;

interface BuildStatus {
  status: string;
  stageIndex: number;
  totalStages: number;
  stageName: string;
  appUrl?: string;
}

interface AppPreviewProps {
  url: string;
  contractAddress: string;
  minidevIdeaId?: string;
  volume24h: number;
}

export default function AppPreview({ url, contractAddress, minidevIdeaId, volume24h }: AppPreviewProps) {
  const [liveUrl, setLiveUrl] = useState(url);
  const [buildStatus, setBuildStatus] = useState<BuildStatus | null>(null);

  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  useEffect(() => {
    // Only poll when: no url yet, volume threshold met, and we have an ideaId to poll
    if (liveUrl || !minidevIdeaId || !volumeMet) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/build-status?contractAddress=${contractAddress}`);
        const data = await res.json();
        setBuildStatus(data);
        if (data.status === "completed" && data.appUrl) {
          setLiveUrl(data.appUrl);
          clearInterval(interval);
        }
      } catch (err) {
        console.error("Failed to poll build status:", err);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [contractAddress, minidevIdeaId, liveUrl, volumeMet]);

  return (
    <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden">
      {liveUrl ? (
        <iframe
          id="app-preview"
          title="App Preview"
          src={liveUrl}
          className="w-full h-[65vh] lg:h-full rounded-2xl"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        />
      ) : (
        <div className="flex items-center justify-center h-full text-text-muted text-sm">
          <AppPreviewLogs
            volume24h={volume24h}
            buildStatus={volumeMet ? buildStatus : null}
          />
        </div>
      )}
    </div>
  );
}
