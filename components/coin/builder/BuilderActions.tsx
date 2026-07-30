"use client";

import { useState } from "react";
import { IoShareOutline, IoCheckmarkOutline } from "react-icons/io5";
import CTAButton from "@/components/ui/CTAButton";

export interface BuilderTokenInfo {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
  poolAddress?: string;
  chainId: number;
}

/** Trade CTA for BUILD — reuses the app's real trade flow (CTAButton). */
export function TradeBuildButton({
  tokenInfo,
  className,
}: {
  tokenInfo: BuilderTokenInfo;
  className?: string;
}) {
  return (
    <div className={className}>
      <CTAButton tokenInfo={tokenInfo} providerMode="context">
        Trade {tokenInfo.symbol}
      </CTAButton>
    </div>
  );
}

/** Share via the Web Share API when available, else copy the page URL. No backend. */
export function ShareButton({ label = "Share" }: { label?: string }) {
  const [copied, setCopied] = useState(false);

  const onShare = async () => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ url, title: document.title });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // user dismissed the share sheet, or clipboard denied — no-op
    }
  };

  return (
    <button
      onClick={onShare}
      className="inline-flex items-center gap-2 border border-border hover:border-border-hover text-foreground font-semibold rounded-full py-2.5 px-5 cursor-pointer"
    >
      {copied ? (
        <IoCheckmarkOutline className="w-4 h-4 text-primary" />
      ) : (
        <IoShareOutline className="w-4 h-4" />
      )}
      {copied ? "Link copied" : label}
    </button>
  );
}
