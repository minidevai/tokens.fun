"use client";

import React, { useState } from "react";
import Link from "next/link";
import { FiCopy } from "react-icons/fi";
import { IoCheckmarkOutline } from "react-icons/io5";

const formatCurrency = (val: number) => {
  if (!val || val === 0) return "$0";
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
  if (val >= 1e3) return `$${(val / 1e3).toFixed(2)}K`;
  return `$${val.toFixed(2)}`;
};

export default function SearchResultRow({ token }: { token: any }) {
  const [copied, setCopied] = useState(false);

  const hasFarcaster = !!token.creatorFarcasterUsername;
  const displayAvatar = token.creatorAvatar;
  const handle = hasFarcaster
    ? token.creatorFarcasterUsername
    : token.creatorTwitterHandle;

  const copyAddress = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(token.tokenAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const shortenAddress = (addr: string) =>
    addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : "";

  return (
    <Link href={`/coin/${token.tokenAddress}`}>
      {/* Mobile & Tablet (< lg): grid-cols-5 (Token: 2, Creator: 1, Address: 1, MCap: 1)
          Desktop (>= lg): grid-cols-12 (Token: 3, Creator: 3, Address: 3, Stats: 3)
      */}
      <div className="grid grid-cols-5 lg:grid-cols-12 items-center p-3 hover:bg-bg-tertiary cursor-pointer transition-colors rounded-2xl group border-b border-border/40 last:border-0 gap-2 md:gap-4">
        {/* LEFT: Token Info - Always visible */}
        <div className="col-span-2 lg:col-span-3 flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 md:h-10 md:w-10 rounded-full overflow-hidden border border-border flex-shrink-0 bg-zinc-900">
            {token.imageUrl ? (
              <img
                src={token.imageUrl}
                alt={token.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center text-[10px] font-bold text-zinc-500 uppercase bg-zinc-800">
                {token.symbol?.slice(0, 2)}
              </div>
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-text truncate text-sm">
              {token.name}
            </span>
            <span className="text-[10px] text-zinc-500 uppercase font-mono">
              {token.symbol}
            </span>
          </div>
        </div>

        {/* 1. Creator Column - Icon only on Mobile/Tablet, Handle on LG */}
        <div className="col-span-1 lg:col-span-3 flex items-center gap-2 min-w-0 lg:px-2">
          <div className="relative flex-shrink-0">
            <div className="h-7 w-7 rounded-full overflow-hidden border border-white/10 bg-zinc-800 shadow-sm">
              {displayAvatar ? (
                <img
                  src={displayAvatar}
                  className="h-full w-full object-cover"
                  alt="creator"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center text-[10px] text-white bg-zinc-700">
                  {handle?.charAt(0).toUpperCase() || "A"}
                </div>
              )}
            </div>
          </div>
          <span className="text-xs font-medium text-zinc-500 truncate lg:inline">
            @{handle || "anon"}
          </span>
        </div>

        {/* 2. Token Address Column - Icon only on Mobile/Tablet, Pill on LG */}
        <div className="hidden col-span-1 lg:col-span-3 md:flex items-center justify-center lg:justify-start">
          <button
            onClick={copyAddress}
            className="flex items-center gap-2 p-2 lg:px-3 lg:py-2.5 rounded-full border border-border hover:border-primary transition-all group/copy shadow-sm bg-transparent"
          >
            <span className="text-xs font-mono text-zinc-600 group-hover/copy:text-text hidden md:inline">
              {shortenAddress(token.tokenAddress)}
            </span>
            {copied ? (
              <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <FiCopy className="w-3.5 h-3.5 text-zinc-600 group-hover/copy:text-text" />
            )}
          </button>
        </div>

        {/* RIGHT: Market Stats - Vol hidden on Mobile/Tablet to keep MCap readable */}
        <div className="col-span-1 lg:col-span-3 flex items-center justify-end gap-8 lg:gap-10 text-right">
          <div className="hidden lg:flex flex-col min-w-[60px]">
            <span className="text-sm text-text font-mono font-medium">
              {formatCurrency(token.volume24h)}
            </span>
          </div>
          <div className="flex flex-col min-w-[60px] md:min-w-[80px]">
            <span className="text-sm text-text font-mono font-medium">
              {formatCurrency(token.marketCap)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
