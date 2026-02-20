"use client";

import clsx from "clsx";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import CTAButton from "./CTAButton";
import type { CardData } from "@/types/card";
import { IoCheckmarkOutline } from "react-icons/io5";
import { FiCopy } from "react-icons/fi";
import { SiFarcaster } from "react-icons/si";
import { FaXTwitter } from "react-icons/fa6";

type Props = {
  data: CardData;
  className?: string;
  showVerifiedTick?: boolean;
};

export default React.memo(function Card({
  data,
  className = "",
  showVerifiedTick = false,
}: Props) {
  const router = useRouter();

  const {
    id = "0x000...000",
    appName = "Untitled App",
    symbol,
    tokenAddress,
    poolAddress,
    authorHandle = "unknown",
    authorAvatar = "",
    tokenImage = "",
    stats = [],
    creatorFarcasterUsername,
    creatorTwitterHandle,
    creatorAvatar,
    farcasterAvatarUrl,
    twitterAvatarUrl,
  } = data ?? {};

  // Determine if we have social handles
  const hasFarcaster = !!creatorFarcasterUsername;
  const hasTwitter = !!creatorTwitterHandle;
  // Use the appropriate avatar based on which social is displayed (Farcaster priority)
  const displayAvatar = hasFarcaster
    ? farcasterAvatarUrl || creatorAvatar || authorAvatar
    : twitterAvatarUrl || creatorAvatar || authorAvatar;

  const [copiedContract, setCopiedContract] = useState(false);

  // Token info for swap modal (Tokens functionality preserved)
  const tokenInfo = tokenAddress
    ? {
        address: tokenAddress,
        symbol: symbol || appName,
        name: appName,
        imageUrl: tokenImage,
        poolAddress,
      }
    : undefined;

  // Helper to parse price change value (handles "+5.66" or "-10.41")
  const getPriceChangeNum = (value: string): number => {
    const cleaned = value.replace(/[^0-9.-]/g, "");
    return parseFloat(cleaned) || 0;
  };

  // Helper for avatar gradient
  const authorFirstLetter = authorHandle.charAt(0).toUpperCase();
  const authorGradient =
    authorFirstLetter.charCodeAt(0) % 2 === 0
      ? "bg-gradient-to-br from-green-400 to-green-600"
      : "bg-gradient-to-br from-orange-400 to-orange-600";

  const navigate = () => {
    router.push(`/coin/${id}`);
  };

  const copyToClipboard = async (text: string, type: "contract") => {
    try {
      await navigator.clipboard.writeText(text);

      setCopiedContract(true);
      setTimeout(() => setCopiedContract(false), 1500);
    } catch (error) {
      console.error("Copy failed:", error);
    }
  };

  const shortenAddress = (addr: string) =>
    `${addr.slice(0, 6)}...${addr.slice(-4)}`;

  return (
    <article
      className={clsx(
        "group w-full overflow-hidden rounded-[2.5rem] bg-bg border border-border transition-all duration-300 cursor-pointer flex flex-col",
        className,
      )}
      onClick={navigate}
    >
      {/* Image */}
      <div className="relative aspect-square w-full overflow-hidden">
        {tokenImage ? (
          <img
            src={tokenImage}
            alt={appName}
            className="h-full w-full object-cover transition-transform duration-500"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-gray-100 to-gray-200" />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />

        {/* Verification Tick - Only show when showVerifiedTick is true */}
        {showVerifiedTick && (
          <div className="absolute top-4 left-4 group/badge">
            <img
              src="/created_w_minidev_verified_tick.png"
              alt="Verified"
              className="w-5 h-5 object-contain"
            />
            <div className="absolute left-0 top-7 opacity-0 group-hover/badge:opacity-100 transition-opacity duration-200 pointer-events-none z-10">
              <div className="bg-gray-900 text-white text-xs rounded-lg px-3 py-1.5 whitespace-nowrap shadow-lg">
                Token deployed from tokens.fun
              </div>
            </div>
          </div>
        )}

        {/* Bottom overlay with creator info and contract address */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
          {/* Creator info - left side with Hover Card logic integrated */}
          {hasFarcaster || hasTwitter ? (
            <div className="group/creator relative flex items-center gap-2 min-w-0">
              {/* Trigger Area */}
              <div className="flex items-center gap-2 min-w-0">
                {/* Relative Container for Avatar + Badge */}
                <div className="relative flex-shrink-0">
                  <div className="h-8 w-8 overflow-hidden rounded-full border border-white/40 bg-gray-300 shadow-sm">
                    {displayAvatar ? (
                      <img
                        src={displayAvatar}
                        alt={authorHandle}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className={`h-full w-full ${authorGradient} flex items-center justify-center text-white text-xs font-semibold`}
                      >
                        {authorFirstLetter}
                      </div>
                    )}
                  </div>

                  {/* Social Badge - Positioned Top Right */}
                  <div className="absolute -top-1 -right-2 bg-white rounded-full shadow-sm border border-gray-100 flex items-center justify-center">
                    {hasFarcaster ? (
                      <SiFarcaster className="w-3.5 h-3.5 rounded-full text-purple-700" />
                    ) : (
                      <FaXTwitter className="w-3 h-3 p-[1px] text-white bg-black rounded-full" />
                    )}
                  </div>
                </div>

                <span className="text-xs font-medium text-white truncate max-w-[100px]">
                  @
                  {hasFarcaster
                    ? creatorFarcasterUsername
                    : creatorTwitterHandle}
                </span>
              </div>

              {/* Hover Card Content - Positioned Above via bottom-full and z-100 */}
              <div
                className="invisible opacity-0 group-hover/creator:visible group-hover/creator:opacity-100 absolute bottom-full left-0 mb-1 z-10 transition-all duration-300 pointer-events-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {hasFarcaster ? (
                  /* Farcaster Hover Card */
                  <div className="w-56 p-2 bg-bg border border-border rounded-[1.5rem] shadow-2xl overflow-hidden">
                    <div className="flex flex-col gap-2">
                      <div className="relative rounded-xl border border-border aspect-[4/3] w-full overflow-hidden bg-zinc-900 shadow-inner">
                        <div className="w-full h-full pointer-events-none">
                          <iframe
                            src={`https://warpcast.com/${creatorFarcasterUsername}`}
                            title="Farcaster Profile"
                            scrolling="no"
                            loading="lazy"
                            className="w-[500%] h-[500%] border-none scale-[0.36] origin-top-left"
                            style={{ overflow: "hidden" }}
                          />
                        </div>
                      </div>
                      <div className="flex flex-col items-center text-center px-1">
                        <p className="text-xs font-bold text-text truncate w-full">
                          @{creatorFarcasterUsername}
                        </p>
                        <p className="text-[9px] text-purple-500 font-semibold uppercase tracking-wider mb-1">
                          Farcaster
                        </p>
                        <a
                          href={`https://warpcast.com/${creatorFarcasterUsername}`}
                          target="_blank"
                          rel="noopener"
                          className="w-full py-1.5 bg-purple-700 text-white text-[10px] rounded-full font-bold hover:bg-purple-600 transition-colors text-center shadow-md"
                        >
                          View Profile
                        </a>
                      </div>
                    </div>
                    {/* Tooltip Arrow pointing down */}
                    <div className="absolute -bottom-1 left-4 w-2 h-2 bg-bg border-b border-r border-border rotate-45"></div>
                  </div>
                ) : (
                  /* Smaller Twitter Hover Card */
                  <div className="w-48 p-3 bg-bg border border-border rounded-xl shadow-2xl">
                    <div className="flex flex-col items-center text-center gap-1.5">
                      <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-white/20">
                        <img
                          src={displayAvatar}
                          className="h-full w-full object-cover"
                          alt="pfp"
                        />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-text truncate max-w-[140px]">
                          @{creatorTwitterHandle}
                        </p>
                        <p className="text-[9px] text-text-muted font-semibold uppercase tracking-wider">
                          Twitter
                        </p>
                      </div>
                      <a
                        href={`https://x.com/${creatorTwitterHandle}`}
                        target="_blank"
                        rel="noopener"
                        className="w-full py-1.5 bg-text text-bg text-[10px] rounded-full font-bold hover:opacity-80 transition-colors text-center"
                      >
                        View Profile
                      </a>
                    </div>
                    {/* Tooltip Arrow pointing down */}
                    <div className="absolute bottom-0 left-4 w-2 h-2 bg-bg border-b border-r border-border rotate-45"></div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div />
          )}

          {/* Contract address and chain - right side */}
          <div className="flex gap-2 items-center">
            <div title="Chain: Base">
              <svg
                viewBox="0 0 15 14"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-6 h-6"
                aria-label="Chain: Base"
              >
                <path
                  d="M7.53667 13.6993C11.2366 13.6993 14.2359 10.6999 14.2359 6.99999C14.2359 3.30008 11.2366 0.30072 7.53667 0.30072C3.83677 0.30072 0.837402 3.30008 0.837402 6.99999C0.837402 10.6999 3.83677 13.6993 7.53667 13.6993Z"
                  fill="#0052FF"
                ></path>
                <path
                  d="M7.56631 11.6554C10.1629 11.6554 12.2677 9.55415 12.2677 6.96213C12.2677 4.37011 10.1629 2.26886 7.56631 2.26886C5.10286 2.26886 3.08194 4.16021 2.88123 6.56762H9.09547V7.35664H2.88123C3.08194 9.76403 5.10286 11.6554 7.56631 11.6554Z"
                  fill="white"
                ></path>
              </svg>
            </div>
            {/* Contract Address Badge */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                copyToClipboard(tokenAddress!, "contract");
              }}
              className="flex items-center gap-2 px-1.5  py-1.5 rounded-full border border-border hover:border-primary transition-colors group"
              title="Click to copy contract address"
            >
              <span className="text-sm text-bg">
                {shortenAddress(tokenAddress!)}
              </span>
              {copiedContract ? (
                <IoCheckmarkOutline className="w-4 h-4 text-primary" />
              ) : (
                <FiCopy className="w-4 h-4 text-bg" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 flex flex-col flex-1">
        <h2 className="text-xl font-bold text-gray-900 truncate mb-4">
          {appName}
          {symbol && (
            <span className="text-gray-400 font-medium text-sm ml-1 uppercase">
              {symbol}
            </span>
          )}
        </h2>

        <div className="mb-6 grid grid-cols-3 gap-2">
          {stats.map((stat) => (
            <div key={stat.id} className="flex flex-col min-w-0">
              <div className="text-[10px] font-bold uppercase text-gray-400 truncate">
                {stat.label}
              </div>
              <div
                className={clsx(
                  "text-sm font-bold truncate",
                  stat.id === "24h△" || stat.label.includes("%")
                    ? getPriceChangeNum(stat.value) >= 0
                      ? "text-emerald-500"
                      : "text-red-500"
                    : "text-gray-900",
                )}
              >
                {stat.value || "--"}
              </div>
            </div>
          ))}
        </div>

        <div onClick={(e) => e.stopPropagation()}>
          <CTAButton className="w-full" tokenInfo={tokenInfo}>
            Trade
          </CTAButton>
        </div>
      </div>
    </article>
  );
});
