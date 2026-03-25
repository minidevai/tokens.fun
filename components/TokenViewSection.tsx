"use client";

import { useState, useEffect } from "react";
import GeckoTerminal from "@/components/GeckoTerminal";
import AppPreview from "@/components/AppPreview";
import { ChevronDown } from "lucide-react";

const VOLUME_REFRESH_MS = 2 * 60 * 1000;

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
  const hasAppPreview = !!(
    appUrl ||
    minidevIdeaId ||
    tokenSource === "minidev"
  );
  const [activeTab, setActiveTab] = useState<"gecko" | "preview">("gecko");
  const [volume24h, setVolume24h] = useState(initialVolume24h);
  const [isSelectOpen, setIsSelectOpen] = useState(false);

  useEffect(() => {
    const fetchVolume = async () => {
      try {
        const res = await fetch(
          `/api/market-data?tokenAddress=${contractAddress}&live=true`,
        );
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data?.volume?.h24 !== undefined) {
          setVolume24h(json.data.volume.h24);
        }
      } catch {
        /* silent */
      }
    };

    const interval = setInterval(fetchVolume, VOLUME_REFRESH_MS);
    return () => clearInterval(interval);
  }, [contractAddress]);

  const tabs = [
    { id: "gecko", label: "GeckoTerminal" },
    { id: "preview", label: "App Preview" },
  ] as const;

  return (
    <section className="flex flex-col h-full">
      {/* 2. Tabs / Select Container */}
      <div className="flex justify-end pr-4 md:pr-12 -mb-[21px] z-20">
        {/* MOBILE: Custom Select (Visible below 'md') */}
        <div className="relative md:hidden w-48">
          <button
            onClick={() => setIsSelectOpen(!isSelectOpen)}
            className="flex items-center justify-between w-full px-5 py-2.5 bg-bg border border-border rounded-full text-sm font-medium shadow-sm text-text"
          >
            {tabs.find((t) => t.id === activeTab)?.label}
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isSelectOpen ? "rotate-180" : ""}`}
            />
          </button>

          {isSelectOpen && (
            <div className="absolute top-full mt-2 w-full bg-bg border border-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200">
              {tabs
                .filter((tab) => tab.id === "gecko" || hasAppPreview)
                .map((tab) => (
                  <button
                    key={tab.id}
                    className={`w-full text-left px-5 py-3 text-sm transition-colors hover:bg-bg-tertiary ${
                      activeTab === tab.id
                        ? "text-text font-bold"
                        : "text-gray-400"
                    }`}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsSelectOpen(false);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* DESKTOP: Original Tabs (Visible 'md' and up) */}
        <div className="hidden md:flex gap-2">
          {tabs
            .filter((tab) => tab.id === "gecko" || hasAppPreview)
            .map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center px-6 py-2 rounded-full border text-sm font-medium transition-all shadow-sm ${
                  activeTab === tab.id
                    ? "bg-bg border-border text-text"
                    : "bg-bg-tertiary border-border text-gray-400 hover:bg-gray-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
        </div>
      </div>

      {/* 3. Content Area */}
      <div className="z-10">
        {activeTab === "gecko" || !hasAppPreview ? (
          poolAddress ? (
            <GeckoTerminal poolAddress={poolAddress} chainId={chainId} />
          ) : (
            <div className="h-[70vh] flex items-center justify-center bg-gray-50 rounded-[2.25rem] text-gray-400 italic border border-border">
              Chart not available
            </div>
          )
        ) : (
          <div className="rounded-[2.25rem] h-[70vh] overflow-hidden bg-bg">
            <AppPreview
              url={appUrl || ""}
              contractAddress={contractAddress}
              minidevIdeaId={minidevIdeaId}
              volume24h={volume24h}
            />
          </div>
        )}
      </div>

      {/* Announcements... */}
      <div className="bg-bg rounded-[2.25rem] mt-6 border border-border/60 p-6">
        <h3 className="font-semibold text-text mb-4">Announcements</h3>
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
