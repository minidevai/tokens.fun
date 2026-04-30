"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import type { SwapTokenInfo } from "@/types/trade";

const TradeModalClient = dynamic(() => import("../TradeModalClient"), {
  ssr: false,
});

type CTAButtonProps = {
  children: React.ReactNode;
  className?: string;
  tokenInfo?: SwapTokenInfo;
  providerMode?: "context" | "isolated";
};

export default function CTAButton({
  children,
  className = "",
  tokenInfo,
  providerMode = "isolated",
}: CTAButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [shouldLoadModal, setShouldLoadModal] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShouldLoadModal(true);
          setIsOpen(true);
        }}
        className={`inline-flex items-center justify-center px-8 py-3 md:py-3.5 rounded-full font-semibold font-funnel-display bg-primary text-primary-foreground cursor-pointer ${className}`}
      >
        {children}
      </button>

      {shouldLoadModal ? (
        <TradeModalClient
          open={isOpen}
          onClose={() => setIsOpen(false)}
          tokenInfo={tokenInfo}
          providerMode={providerMode}
        />
      ) : null}
    </>
  );
}
