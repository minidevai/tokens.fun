"use client";

import { useState, useEffect, useRef } from "react";
import AppPreviewLogs from "./AppPreviewLogs";
import { Safari } from "./ui/safari"; // Adjust this path if your folder structure differs

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1",
);

interface AppPreviewProps {
  url: string;
  contractAddress: string;
  minidevIdeaId?: string;
  volume24h: number;
}

export default function AppPreview({
  url,
  contractAddress,
  volume24h,
}: AppPreviewProps) {
  const [finalUrl, setFinalUrl] = useState(url || "");
  const [previewUrl, setPreviewUrl] = useState("");
  const [isCompleted, setIsCompleted] = useState(!!url);
  const [setupUrl, setSetupUrl] = useState("");
  const [buildStatus, setBuildStatus] = useState<string>("pending");

  const volumeMet = volume24h >= VOLUME_THRESHOLD;
  const activeUrl = finalUrl || previewUrl;
  const isPreviewOnly = !!previewUrl && !finalUrl;

  // Track whether we've ever seen volume met or a non-pending status
  // so we keep polling even if volume24h fluctuates
  const shouldPollRef = useRef(false);
  if (volumeMet || buildStatus !== "pending") {
    shouldPollRef.current = true;
  }

  useEffect(() => {
    // Already have the final URL — nothing to poll for
    if (finalUrl) {
      console.log(
        "[AppPreview] finalUrl already set, skipping poll:",
        finalUrl,
      );
      return;
    }

    // Volume not met and no build activity yet — don't poll
    if (!shouldPollRef.current) {
      console.log(
        "[AppPreview] volume not met and no build activity, skipping poll. volume24h:",
        volume24h,
        "threshold:",
        VOLUME_THRESHOLD,
      );
      return;
    }

    console.log(
      "[AppPreview] Starting poll for contractAddress:",
      contractAddress,
    );

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/app-status?contractAddress=${contractAddress}`,
        );
        const data = await res.json();

        console.log("[AppPreview] poll response:", JSON.stringify(data));

        if (data.status && data.status !== buildStatus) {
          setBuildStatus(data.status);
        }

        // If already completed, go straight to final — no intermediate states
        if (data.status === "completed" && data.appUrl) {
          console.log("[AppPreview] build completed, appUrl:", data.appUrl);
          setIsCompleted(true);
          setFinalUrl(data.appUrl);
          setPreviewUrl("");
          return;
        }

        // Only show preview if not yet completed
        if (data.previewUrl && !previewUrl) {
          console.log("[AppPreview] setting previewUrl:", data.previewUrl);
          setPreviewUrl(data.previewUrl);
        }

        if (data.setupUrl && !setupUrl) {
          console.log("[AppPreview] setting setupUrl:", data.setupUrl);
          setSetupUrl(data.setupUrl);
        }
      } catch (err) {
        console.error("[AppPreview] poll error:", err);
      }
    };

    poll();
    const interval = setInterval(poll, 8000);
    return () => clearInterval(interval);
  }, [contractAddress, finalUrl]);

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
              {/* {isPreviewOnly && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/70 text-white text-xs font-medium px-3 py-1.5 rounded-full backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
                  Preview Live — Final deployment in progress
                  {setupUrl && (
                    <a
                      href={setupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-white/20 text-white border border-white/30 rounded-full hover:bg-white/30 transition-colors whitespace-nowrap"
                    >
                      Configure
                    </a>
                  )}
                </div>
              )} */}
              {/* {!isPreviewOnly && isCompleted && ( */}
              {/* // <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/70 text-white text-xs font-medium px-3 py-1.5 rounded-full backdrop-blur-sm">
                //   <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
                //   Live
                // </div>
              // )} */}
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
