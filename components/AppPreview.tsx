"use client";

import { useState, useEffect } from "react";
import AppPreviewLogs from "./AppPreviewLogs";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1"
);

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

export default function AppPreview({ url, contractAddress, volume24h }: AppPreviewProps) {
  const [liveUrl, setLiveUrl] = useState(url || "");
  const [buildStatus, setBuildStatus] = useState<BuildStatus | null>(null);
  const [stageHistory, setStageHistory] = useState<Record<number, string>>({});

  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  useEffect(() => {
    // Poll whenever volume is met and no live URL yet
    if (liveUrl || !volumeMet) return;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/build-status?contractAddress=${contractAddress}`
        );
        const data = await res.json();

        // Update build status if we have valid stage data
        if (data.stageIndex !== undefined && data.totalStages) {
          setBuildStatus(data);
          // Accumulate stage names so completed steps keep their real names
          if (data.stageName) {
            setStageHistory((prev) =>
              prev[data.stageIndex] === data.stageName
                ? prev
                : { ...prev, [data.stageIndex]: data.stageName }
            );
          }
        }

        // Preview ready — show iframe
        if (data.status === "completed" && data.appUrl) {
          // Mark all stages as complete in the UI, then switch to iframe
          setBuildStatus(data);
          setLiveUrl(data.appUrl);
        }
      } catch (err) {
        console.error("Failed to poll build status:", err);
      }
    };

    poll(); // Run immediately on mount
    const interval = setInterval(poll, 5000);
    return () => clearInterval(interval);
  }, [contractAddress, liveUrl, volumeMet]);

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
        <div className="flex items-center justify-center h-full">
          <AppPreviewLogs
            volume24h={volume24h}
            buildStatus={volumeMet ? buildStatus : null}
            stageHistory={stageHistory}
          />
        </div>
      )}
    </div>
  );
}
