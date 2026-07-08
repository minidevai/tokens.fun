"use client";

import clsx from "clsx";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import CTAButton from "../ui/CTAButton";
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
    chainId,
    hookAddress,
    description,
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
    href,
    builderHref,
    linkedTokenImage,
  } = data ?? {};

  // Determine if we have social handles
  const hasFarcaster = !!creatorFarcasterUsername;
  const hasTwitter = !!creatorTwitterHandle;

  // 1. Waterfall logic: Farcaster -> Twitter -> Fallbacks
  let rawAvatar =
    farcasterAvatarUrl || twitterAvatarUrl || creatorAvatar || authorAvatar;

  // 2. Apply Twitter High-Res Fix
  if (rawAvatar?.includes("twimg.com")) {
    rawAvatar = rawAvatar.replace("_normal.", "_400x400.");
  }

  const displayAvatar = rawAvatar;
  // Use the appropriate avatar based on which social is displayed (Farcaster priority)
  // const displayAvatar = hasFarcaster
  //   ? farcasterAvatarUrl || creatorAvatar || authorAvatar
  //   : twitterAvatarUrl || creatorAvatar || authorAvatar;

  const [copiedContract, setCopiedContract] = useState(false);

  // Token info for swap modal (Tokens functionality preserved)
  const tokenInfo = tokenAddress
    ? {
        address: tokenAddress,
        symbol: symbol || appName,
        name: appName,
        imageUrl: tokenImage,
        poolAddress,
        chainId,
        hookAddress,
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
    // href override lets app-centric cards route to /app/[appId] instead of
    // /coin/[tokenAddress]. Fallback preserves the legacy per-token path.
    router.push(href ?? `/coin/${id}`);
  };

  const copyToClipboard = async (text: string) => {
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

  // Find specific stats for the combined display
  const mcapStat = stats.find((s) => s.label === "Market Cap");
  const changeStat = stats.find((s) => s.id === "24h△");
  const volStat = stats.find((s) => s.label === "Volume");

  return (
    <article
      className={clsx(
        "group w-full bg-card border border-border p-6 rounded-[3rem] transition-all duration-300 hover:border-border-hover flex flex-col justify-between min-h-[280px] cursor-pointer",
        className,
      )}
      onClick={navigate}
    >
      <div>
        {/* Top Section: Identity (Horizontal Layout) */}
        <div className="flex gap-4 mb-5">
          {/* Framed Image */}
          <div className="relative w-[92px] h-[92px] shrink-0 border border-border rounded-3xl overflow-hidden bg-white group-hover:border-primary/20 transition-colors">
            {tokenImage ? (
              <img
                src={tokenImage}
                alt={appName}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200" />
            )}

            {/* {showVerifiedTick && (
              <div className="absolute top-1 left-1">
                <img
                  src="/created_w_minidev_verified_tick.png"
                  alt="Verified"
                  className="w-4 h-4 object-contain"
                />
              </div>
            )} */}
          </div>

          <div className="flex flex-col justify-center min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold text-foreground truncate">
                {appName}
              </h2>
              {symbol && (
                <span className="flex gap-1 bg-accent uppercase text-muted-foreground border border-border px-2 py-1 text-xs font-bold rounded-full">
                  {/* Ticker pill shows the LINKED TOKEN's own image (which
                      is fixed regardless of the app being displayed) so
                      viewers can identify the backing coin visually.
                      Falls back to tokenImage when linkedTokenImage is
                      absent (legacy token-centric cards). */}
                  {(linkedTokenImage ?? tokenImage) ? (
                    <img
                      src={linkedTokenImage ?? tokenImage}
                      alt={symbol}
                      className="w-4 h-4 rounded-md object-cover"
                    />
                  ) : (
                    <div className="h-4 w-auto bg-gradient-to-br from-gray-100 to-gray-200" />
                  )}
                  {symbol}
                </span>
              )}
            </div>
            {/* <h2 className="text-sm font-bold text-muted-foreground truncate">
              {appName}
            </h2> */}

            {/* Description Styled like MyAppsCard */}
            {description && (
              <p className="text-muted-foreground text-xs mt-1 leading-snug line-clamp-2">
                {description}
              </p>
            )}

            {/* Base Logo + Contract Address row */}
            <div className="flex items-center gap-2 mt-1.5">
              <div title="Chain: Base" className="shrink-0">
                <svg viewBox="0 0 15 14" fill="none" className="w-4 h-4">
                  <path
                    d="M7.53667 13.6993C11.2366 13.6993 14.2359 10.6999 14.2359 6.99999C14.2359 3.30008 11.2366 0.30072 7.53667 0.30072C3.83677 0.30072 0.837402 3.30008 0.837402 6.99999C0.837402 10.6999 3.83677 13.6993 7.53667 13.6993Z"
                    fill="#0052FF"
                  />
                  <path
                    d="M7.56631 11.6554C10.1629 11.6554 12.2677 9.55415 12.2677 6.96213C12.2677 4.37011 10.1629 2.26886 7.56631 2.26886C5.10286 2.26886 3.08194 4.16021 2.88123 6.56762H9.09547V7.35664H2.88123C3.08194 9.76403 5.10286 11.6554 7.56631 11.6554Z"
                    fill="white"
                  />
                </svg>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  copyToClipboard(tokenAddress!);
                }}
                className="flex items-center pt-0.5 gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors"
              >
                {shortenAddress(tokenAddress || "0x000...")}
                {copiedContract ? (
                  <IoCheckmarkOutline size={12} />
                ) : (
                  <FiCopy size={10} />
                )}
              </button>
            </div>
          </div>
        </div>

        <hr className="border-border mb-5" />

        {/* Stats and Builder Section */}
        <div className="grid grid-cols-5 gap-3 mb-7">
          {/* The 4 Stats Columns */}
          {stats.map((stat) => (
            <div key={stat.id} className="flex flex-col min-w-0">
              {/* Label - Fixed height for alignment */}
              <div className="text-[10px] font-bold uppercase text-gray-400 truncate mb-2">
                {stat.label}
              </div>
              {/* Value - Forced to h-7 (28px) to match avatar height */}
              <div
                className={clsx(
                  "text-sm font-bold truncate flex items-center min-h-[28px]",
                  stat.id === "revenue" &&
                    "bg-gradient-to-br from-green-400 via-green-500 to-green-700 bg-clip-text text-transparent font-bold",
                  stat.id === "24h△" || stat.label.includes("%")
                    ? getPriceChangeNum(stat.value) >= 0
                      ? "text-success"
                      : "text-destructive"
                    : "text-gray-900",
                )}
              >
                {stat.value || "--"}
              </div>
            </div>
          ))}

          {/* The 5th Column: Builder */}
          <div className="flex flex-col items-end min-w-0">
            {/* Label aligned with stat labels */}
            <div className="text-[10px] font-bold uppercase text-gray-400 truncate mb-2 pr-1">
              builder
            </div>

            {(hasFarcaster || hasTwitter || builderHref) && (
              <div className="relative flex items-center justify-end w-full">
                {builderHref ? (
                  /* Internal builder profile path. The builder is a
                     first-class entity on tokens.fun, so the avatar links
                     directly to our own /profile/[wallet] page — no
                     Farcaster/X social badge, no hover popover, no external
                     link. Cleaner UX, matches the user's mental model that
                     clicking the builder opens the builder's page here. */
                  <a
                    href={builderHref}
                    onClick={(e) => e.stopPropagation()}
                    title="View builder profile"
                    className="flex items-center gap-1.5 min-h-[28px] rounded-full hover:opacity-80 transition-opacity"
                  >
                    <div className="relative h-7 w-7 shrink-0 rounded-full border border-border overflow-hidden">
                      {displayAvatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={displayAvatar}
                          alt="builder"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className={`h-full w-full rounded-full ${authorGradient} flex items-center justify-center text-[10px] text-white font-bold`}
                        >
                          {authorFirstLetter}
                        </div>
                      )}
                    </div>
                  </a>
                ) : (
                  /* Legacy path — no internal builder page available, so
                     the hover popover offers a link out to Farcaster / X. */
                  <div className="group/creator relative flex items-center justify-end w-full">
                    <div className="flex items-center gap-1.5 cursor-pointer min-h-[28px]">
                      <div className="relative h-7 w-7 shrink-0 rounded-full border border-border">
                        {displayAvatar ? (
                          <img
                            src={displayAvatar}
                            alt="pfp"
                            className="h-full w-full object-cover rounded-full"
                          />
                        ) : (
                          <div
                            className={`h-full w-full rounded-full ${authorGradient} flex items-center justify-center text-[10px] text-white font-bold`}
                          >
                            {authorFirstLetter}
                          </div>
                        )}
                        <div className="absolute -top-1 -right-1 z-10">
                          {hasFarcaster ? (
                            <SiFarcaster className="w-3.5 h-3.5 bg-white border-2 border-purple-700 text-purple-700 rounded-full" />
                          ) : (
                            <FaXTwitter className="w-3.5 h-3.5 bg-black border-2 border-black text-white rounded-full" />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="invisible opacity-0 group-hover/creator:visible group-hover/creator:opacity-100 absolute -bottom-16 right-full pr-2 mb-2 z-10 transition-all duration-300">
                      {hasFarcaster ? (
                        <div className="w-64 p-2 bg-background border-2 border-border rounded-[1.5rem]">
                          <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-3 p-3 rounded-xl border border-border bg-secondary">
                              <div className="h-12 w-12 overflow-hidden rounded-full border border-border">
                                {displayAvatar ? (
                                  <img
                                    src={displayAvatar}
                                    className="h-full w-full object-cover"
                                    alt="creator avatar"
                                  />
                                ) : (
                                  <div
                                    className={`h-full w-full rounded-full ${authorGradient} flex items-center justify-center text-sm text-white font-bold`}
                                  >
                                    {authorFirstLetter}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-foreground truncate">
                                  @{creatorFarcasterUsername}
                                </p>
                                <p className="text-[10px] text-purple-500 font-semibold uppercase tracking-wider">
                                  Farcaster Profile
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-col items-center text-center px-1">
                              <p className="text-xs font-bold text-foreground">
                                @{creatorFarcasterUsername}
                              </p>
                              <a
                                href={`https://warpcast.com/${creatorFarcasterUsername}`}
                                target="_blank"
                                rel="noopener"
                                className="w-full mt-1 py-2.5 bg-purple-700 text-white text-[10px] rounded-full font-bold"
                              >
                                View Profile
                              </a>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="w-48 p-4 bg-background border-2 border-border rounded-xl">
                          <div className="flex flex-col items-center text-center gap-1.5">
                            <div className="h-10 w-10 overflow-hidden rounded-full border border-border">
                              <img
                                src={displayAvatar}
                                className="h-full w-full object-cover"
                                alt="pfp"
                              />
                            </div>
                            <p className="text-xs font-bold text-foreground">
                              @{creatorTwitterHandle}
                            </p>
                            <a
                              href={`https://x.com/${creatorTwitterHandle}`}
                              target="_blank"
                              rel="noopener"
                              className="w-full py-2.5 bg-foreground text-background text-[10px] rounded-full font-bold"
                            >
                              View Profile
                            </a>
                          </div>
                        </div>
                      )}
                      <div className="absolute bottom-16 right-1 w-2 h-2 bg-background border-t-2 border-r-2 border-border rotate-45"></div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Trade Button */}
        <div onClick={(e) => e.stopPropagation()}>
          <CTAButton
            className="w-full py-4 rounded-2xl text-base font-bold"
            tokenInfo={tokenInfo}
          >
            Trade
          </CTAButton>
        </div>
      </div>
    </article>
  );
});
