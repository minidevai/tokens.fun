"use client";

import { useState, useEffect } from "react";
import GeckoTerminal from "@/components/GeckoTerminal";
import AppPreview from "@/components/AppPreview";

const VOLUME_REFRESH_MS = 2 * 60 * 1000; // 2 minutes

interface TokenViewSectionProps {
  poolAddress: string | null;
  chainId: number;
  contractAddress: string;
  appUrl?: string;
  minidevIdeaId?: string;
  tokenSource?: string | null;
  volume24h: number;
}

export default function TokenViewSection({
  poolAddress,
  chainId,
  contractAddress,
  appUrl,
  minidevIdeaId,
  tokenSource,
  volume24h: initialVolume24h,
}: TokenViewSectionProps) {
  // External tokens with no app URL and no minidev idea have no app to preview
  const hasAppPreview = !!(appUrl || minidevIdeaId || tokenSource === "minidev");
  const [activeTab, setActiveTab] = useState<"gecko" | "preview">("gecko");
  const [volume24h, setVolume24h] = useState(initialVolume24h);

  useEffect(() => {
    const fetchVolume = async () => {
      try {
        const res = await fetch(`/api/market-data?tokenAddress=${contractAddress}&live=true`);
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data?.volume?.h24 !== undefined) {
          setVolume24h(json.data.volume.h24);
        }
      } catch {
        // silent — keep existing value
      }
    };

    const interval = setInterval(fetchVolume, VOLUME_REFRESH_MS);
    return () => clearInterval(interval);
  }, [contractAddress]);

  return (
    <section className="flex flex-col h-full">
      {/* 1. Progress Bar Section */}
      {/* {tokenSource === "minidev" && volume24h < 1 && ( */}
      {/* <div className="mb-6 p-6 bg-bg border border-border rounded-[2.25rem]">
        <div className="flex items-center justify-between mb-3">
          <span className="font-semibold text-text">
            Idea{" "}
          </span>
          <span className="text-xs font-medium text-text-muted">
            ${volume24h.toFixed(2)} / $1.00
          </span>
        </div>
        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-200/50">
          <div
            className="h-full bg-green-500 rounded-full transition-all duration-500 relative animate-dots"
            style={{
              width: `${Math.min(100, (volume24h / 1) * 100)}%`,
              backgroundImage: `
        radial-gradient(circle, rgba(255,255,255,0.4) 20%, transparent 20%)
      `,
              backgroundSize: "15px 100%",
            }}
          />
        </div>
        <p className="text-xs text-text-muted mt-3">
          Hit the volume target and your app gets built.
        </p>
      </div> */}
      {/* )} */}

      {/* 2. Tabs Container - Using negative margin to sit on the border */}
      <div className="flex justify-end gap-2 pr-12 -mb-[21px] z-20">
        <button
          onClick={() => setActiveTab("gecko")}
          className={`flex items-center px-6 py-2 rounded-full border text-sm font-medium transition-all shadow-sm ${
            activeTab === "gecko"
              ? "bg-bg border-border text-text"
              : "bg-bg-tertiary border-border text-gray-400 hover:bg-gray-200"
          }`}
        >
          GeckoTerminal
        </button>
        {hasAppPreview && (
          <button
            onClick={() => setActiveTab("preview")}
            className={`flex items-center px-6 py-2 rounded-full border text-sm font-medium transition-all shadow-sm ${
              activeTab === "preview"
                ? "bg-bg border-border text-text"
                : "bg-bg-tertiary border-border text-gray-400 hover:bg-gray-200"
            }`}
          >
            App Preview
          </button>
        )}
      </div>

      {/* 3. Content Area */}
      <div className="z-10">
        {activeTab === "gecko" || !hasAppPreview ? (
          poolAddress ? (
            <GeckoTerminal poolAddress={poolAddress} chainId={chainId} />
          ) : (
            <div className="h-[70vh] flex items-center justify-center bg-gray-50 rounded-[2.25rem] text-gray-400 italic">
              Chart not available
            </div>
          )
        ) : (
          <div className="rounded-[2.25rem] h-[70vh] overflow-hidden">
            <AppPreview
            url={appUrl || ""}
            contractAddress={contractAddress}
            minidevIdeaId={minidevIdeaId}
            volume24h={volume24h}
          />
          </div>
        )}
      </div>

      {/* Announcements Section */}
      <div className="bg-bg rounded-[2.25rem] mt-6 border border-border/60 p-6">
        <div className="flex items-center gap-2 mb-4">
          <h3 className="font-semibold text-text">Announcements</h3>
        </div>

        <div className="min-h-[310px] flex flex-col items-center justify-center">
          <p className="text-xs text-text-muted font-medium">
            X feed placeholder
          </p>
          <span className="text-[10px] text-text-muted/50 mt-1">
            Stay tuned for updates
          </span>
        </div>
      </div>
    </section>
  );
}
