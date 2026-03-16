"use client";

import { useState } from "react";
import GeckoTerminal from "@/components/GeckoTerminal";
import AppPreview from "@/components/AppPreview";

interface TokenViewSectionProps {
  poolAddress: string | null;
  chainId: number;
  contractAddress: string;
  appUrl?: string;
}

export default function TokenViewSection({
  poolAddress,
  chainId,
  contractAddress,
  appUrl,
}: TokenViewSectionProps) {
  const [activeTab, setActiveTab] = useState<"gecko" | "preview">("gecko");

  return (
    <section className="relative flex flex-col h-full pt-4">
      {/* Toggle Buttons: Absolute positioned to the top-right border area */}
      <div className="absolute top-[-10px] right-10 flex gap-2 z-20">
        <button
          onClick={() => setActiveTab("gecko")}
          className={`flex items-center gap-1.5 px-3 py-2.5 rounded-full 
              min-h-[40px] border border-border text-sm font-medium transition-all
              ${
                activeTab === "gecko"
                  ? `bg-bg pr-6 pl-6`
                  : "bg-bg-secondary text-gray-500 hover:bg-gray-200 pr-6 pl-6"
              }`}
        >
          GeckoTerminal
        </button>
        <button
          onClick={() => setActiveTab("preview")}
          className={`flex items-center gap-1.5 px-3 py-2.5 rounded-full 
              min-h-[40px] border border-border text-sm font-medium transition-all
              ${
                activeTab === "preview"
                  ? `bg-bg pr-6 pl-6`
                  : "bg-bg-secondary text-gray-500 hover:bg-gray-200 pr-6 pl-6"
              }`}
        >
          App Preview
        </button>
      </div>

      {/* Main Content Area with Border */}
      <div className="flex-1 overflow-hidden bg-bg z-10">
        {activeTab === "gecko" ? (
          poolAddress ? (
            <GeckoTerminal poolAddress={poolAddress} chainId={chainId} />
          ) : (
            <div className="flex items-center justify-center h-full bg-gray-100 rounded-lg">
              <p className="text-gray-500">
                Chart not available - Pool data pending
              </p>
            </div>
          )
        ) : (
          <AppPreview url={appUrl || ""} />
        )}
      </div>
    </section>
  );
}
