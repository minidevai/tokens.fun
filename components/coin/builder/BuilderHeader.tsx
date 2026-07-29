"use client";

import { useState } from "react";
import { IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";
import ChainBadge from "@/components/ChainBadge";
import {
  creatorAttribution,
  shortenCreatorAddress,
} from "@/lib/builder/creatorAttribution";
import {
  TradeBuildButton,
  ShareButton,
  type BuilderTokenInfo,
} from "./BuilderActions";
import TimeAgo from "./TimeAgo";

function chainName(chainId: number): string {
  if (chainId === 8453) return "Base";
  if (chainId === 4663) return "Robinhood Chain";
  if (chainId === 10143) return "Monad";
  return "Unknown";
}

/** Builder identity header, above Overview/Market. No Follow button. */
export default function BuilderHeader({
  name,
  imageUrl,
  description,
  chainId,
  contractAddress,
  creatorHandle,
  creatorAddress,
  tokenInfo,
  lastActiveIso,
}: {
  name: string;
  imageUrl?: string | null;
  description: string;
  chainId: number;
  contractAddress: string;
  creatorHandle?: string | null;
  creatorAddress?: string | null;
  tokenInfo: BuilderTokenInfo;
  lastActiveIso?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(contractAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard denied — no-op */
    }
  };

  return (
    <header className="rounded-2xl border border-border bg-background p-5 md:p-6 mb-4">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={`${name} logo`}
              className="w-14 h-14 md:w-16 md:h-16 rounded-2xl object-cover flex-shrink-0"
            />
          ) : (
            <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-secondary flex-shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">
                {name}
              </h1>
              <span className="text-sm font-semibold text-muted-foreground border border-border rounded-full px-2 py-0.5">
                {tokenInfo.symbol}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground max-w-xl">
              {description}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border bg-secondary text-sm">
                <ChainBadge chainId={chainId} size={16} />
                <span className="font-medium text-foreground">
                  {chainName(chainId)}
                </span>
              </span>
              <button
                onClick={copy}
                title="Copy contract address"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border bg-secondary hover:bg-gray-100 transition-colors group"
              >
                <span className="text-sm font-medium text-foreground">
                  {shortenCreatorAddress(contractAddress)}
                </span>
                {copied ? (
                  <IoCheckmarkOutline className="w-4 h-4 text-primary" />
                ) : (
                  <FiCopy className="w-4 h-4 text-muted-foreground group-hover:text-foreground" />
                )}
              </button>
              <span className="text-sm text-muted-foreground">
                {creatorAttribution({
                  handle: creatorHandle,
                  address: creatorAddress,
                })}
              </span>
              {lastActiveIso && (
                <span className="text-xs text-muted-foreground/70">
                  <TimeAgo iso={lastActiveIso} prefix="· Active " />
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-shrink-0">
          <ShareButton />
          <TradeBuildButton tokenInfo={tokenInfo} />
        </div>
      </div>
    </header>
  );
}
