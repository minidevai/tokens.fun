"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";
import AppPreviewLogs from "./AppPreviewLogs";
import { Safari } from "./ui/safari";

interface AppPreviewProps {
  url: string;
  contractAddress: string;
  minidevIdeaId?: string;
  volume24h: number;
  tokenAdmin?: string | null;
}

export default function AppPreview({
  url,
  contractAddress,
  minidevIdeaId,
  volume24h,
  tokenAdmin,
}: AppPreviewProps) {
  const router = useRouter();
  const { user, authenticated } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase();

  const isOwner =
    authenticated &&
    !!connectedWallet &&
    !!tokenAdmin &&
    connectedWallet === tokenAdmin.toLowerCase();

  const [finalUrl, setFinalUrl] = useState(url || "");
  const [previewUrl, setPreviewUrl] = useState("");
  const [isCompleted, setIsCompleted] = useState(!!url);
  const [setupUrl, setSetupUrl] = useState("");
  const [isDeploying, setIsDeploying] = useState(false);

  const DEPLOYING_KEY = `go_live_deploying_${contractAddress}`;

  // Read deploying flag (set by go-live page after successful submit)
  useEffect(() => {
    const ts = localStorage.getItem(DEPLOYING_KEY);
    if (ts && Date.now() - parseInt(ts) < 2 * 60 * 60 * 1000) {
      setIsDeploying(true);
    }
  }, [DEPLOYING_KEY]);

  // Clear deploying flag once final deploy completes
  useEffect(() => {
    if (isCompleted) {
      localStorage.removeItem(DEPLOYING_KEY);
      setIsDeploying(false);
    }
  }, [isCompleted, DEPLOYING_KEY]);

  const activeUrl = finalUrl || previewUrl;

  useEffect(() => {
    if (finalUrl) return;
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

  function handleGoLive() {
    router.push(`/coin/${contractAddress}/go-live`);
  }

  return (
    <div className="w-full h-full p-4 rounded-[2.25rem] border overflow-hidden flex items-center justify-center bg-bg/50">
      <div className="w-full max-w-5xl">
        {activeUrl ? (
          <div className="w-full">
            {/* Go Live banner — only for owner, only until final deployment */}
            {!isCompleted && isOwner && minidevIdeaId && (
              <div className="flex items-center justify-between px-4 py-2.5 mb-3 bg-bg border border-border rounded-2xl">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  <span className="text-xs font-medium text-text">
                    {isDeploying
                      ? "Deploying your app…"
                      : "Preview is live — ready to deploy"}
                  </span>
                </div>
                {!isDeploying && (
                  <button
                    onClick={handleGoLive}
                    className="px-3 py-1 text-[11px] font-bold uppercase tracking-wide bg-primary text-white rounded-full hover:bg-primary/90 transition-colors"
                  >
                    Go Live
                  </button>
                )}
              </div>
            )}
            <Safari url={activeUrl} className="w-full mt-2">
              <div className="relative w-full h-full bg-white">
                <iframe
                  id="app-preview"
                  title="App Preview"
                  src={activeUrl}
                  className="w-full h-full border-none"
                  sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                />
              </div>
            </Safari>
          </div>
        ) : (
          <Safari url={activeUrl} className="w-full mt-2">
            <div className="flex relative items-center justify-center h-full w-full bg-bg">
              <AppPreviewLogs
                volume24h={volume24h}
                isCompleted={isCompleted}
                hasPreview={!!previewUrl}
                // setupUrl={setupUrl}
                onGoLive={
                  isOwner && minidevIdeaId && !isDeploying
                    ? handleGoLive
                    : undefined
                }
                isDeploying={isDeploying}
              />
            </div>
          </Safari>
        )}
      </div>
    </div>
  );
}
