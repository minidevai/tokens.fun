"use client";

import React, { useState, useRef, useEffect } from "react";
import clsx from "clsx";
import { FiCopy } from "react-icons/fi";
import { IoCheckmarkOutline } from "react-icons/io5";
import AppCard, { AppCardData } from "./AppCard";
import CTAButton from "../ui/CTAButton";

export interface TokenCardData {
  tokenAddress: string;
  tokenName: string;
  tokenSymbol: string;
  tokenImage?: string;
  marketCap?: string;
  volume24h?: string;
  priceChange24h?: string;
  revenue?: string;
  apps: AppCardData[];
  poolAddress?: string;
}

type Props = {
  data: TokenCardData;
  className?: string;
};

export default function TokenCard({ data, className = "" }: Props) {
  const {
    tokenAddress,
    tokenName,
    tokenSymbol,
    tokenImage,
    marketCap,
    volume24h,
    priceChange24h,
    apps,
  } = data;

  const [copied, setCopied] = useState(false);

  // Carousel States
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  // Check scroll position to enable/disable buttons
  const checkScroll = () => {
    const container = scrollRef.current;
    if (!container) return;

    setCanScrollPrev(container.scrollLeft > 0);
    setCanScrollNext(
      container.scrollLeft < container.scrollWidth - container.clientWidth - 10,
    );
  };

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    checkScroll();
    container.addEventListener("scroll", checkScroll);
    window.addEventListener("resize", checkScroll);

    return () => {
      container.removeEventListener("scroll", checkScroll);
      window.removeEventListener("resize", checkScroll);
    };
  }, []);

  const scrollByCard = (direction: "prev" | "next") => {
    const container = scrollRef.current;
    if (!container) return;

    const card = container.querySelector<HTMLElement>("[data-card]");
    if (!card) return;

    const scrollAmount = card.offsetWidth + 16;
    container.scrollBy({
      left: direction === "next" ? scrollAmount : -scrollAmount,
      behavior: "smooth",
    });
  };

  // Mouse/Touch drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    const container = scrollRef.current;
    if (!container) return;

    setIsDragging(true);
    setStartX(e.pageX - container.offsetLeft);
    setScrollLeft(container.scrollLeft);
    container.style.cursor = "grabbing";
    container.style.userSelect = "none";
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    if (scrollRef.current) {
      scrollRef.current.style.cursor = "grab";
      scrollRef.current.style.userSelect = "auto";
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    e.preventDefault();

    const container = scrollRef.current;
    if (!container) return;

    const x = e.pageX - container.offsetLeft;
    const walk = (x - startX) * 2;
    container.scrollLeft = scrollLeft - walk;
  };

  const handleMouseLeave = () => {
    if (isDragging) {
      setIsDragging(false);
      if (scrollRef.current) {
        scrollRef.current.style.cursor = "grab";
      }
    }
  };

  const copyAddress = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(tokenAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const shortAddress = `${tokenAddress.slice(0, 6)}...${tokenAddress.slice(-4)}`;

  const changeNum = parseFloat(
    (priceChange24h ?? "0").replace(/[^0-9.-]/g, ""),
  );
  const changeColor = changeNum >= 0 ? "text-success-500" : "text-negative";

  const stats = [
    { label: "Market Cap", value: marketCap ?? "--" },
    { label: "Volume", value: volume24h ?? "--" },
    {
      label: "24h Change",
      value: priceChange24h ?? "--",
      className: changeColor,
    },
  ];

  return (
    <div
      className={clsx(
        "w-full bg-secondary border border-border rounded-[2.5rem] overflow-hidden",
        className,
      )}
    >
      {/* Token Header */}
      <div className="px-6 pt-6 pb-5 relative">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          {/* Left: Token Identity */}
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl border border-border overflow-hidden shrink-0 bg-gray-100">
              {tokenImage ? (
                <img
                  src={tokenImage}
                  alt={tokenName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-primary/30 to-primary/10 flex items-center justify-center text-primary text-xl font-bold">
                  {tokenName.charAt(0)}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 md:gap-3">
                <span className="text-foreground font-bold text-2xl leading-none">
                  {tokenName}
                </span>
                {tokenSymbol && (
                  <span className="bg-gray-100 text-subtle-foreground text-xs font-bold uppercase px-3 h-[38px] flex items-center justify-center rounded-full border border-border">
                    {tokenSymbol}
                  </span>
                )}
                {/* Address */}
                <div className="flex border border-border bg-background px-3 h-[38px] rounded-full items-center justify-center gap-1.5">
                  {/* Base Chain Icon */}
                  <svg
                    viewBox="0 0 15 14"
                    fill="none"
                    className="w-3.5 h-3.5 shrink-0"
                  >
                    <path
                      d="M7.53667 13.6993C11.2366 13.6993 14.2359 10.6999 14.2359 6.99999C14.2359 3.30008 11.2366 0.30072 7.53667 0.30072C3.83677 0.30072 0.837402 3.30008 0.837402 6.99999C0.837402 10.6999 3.83677 13.6993 7.53667 13.6993Z"
                      fill="#0052FF"
                    />
                    <path
                      d="M7.56631 11.6554C10.1629 11.6554 12.2677 9.55415 12.2677 6.96213C12.2677 4.37011 10.1629 2.26886 7.56631 2.26886C5.10286 2.26886 3.08194 4.16021 2.88123 6.56762H9.09547V7.35664H2.88123C3.08194 9.76403 5.10286 11.6554 7.56631 11.6554Z"
                      fill="white"
                    />
                  </svg>
                  <button
                    onClick={copyAddress}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
                  >
                    {shortAddress}
                    {copied ? (
                      <IoCheckmarkOutline size={11} className="text-primary" />
                    ) : (
                      <FiCopy size={10} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Stats Row */}
          <div className="flex items-center gap-5 flex-wrap">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col items-end gap-0.5">
                <span className="text-[10px] uppercase font-bold tracking-wide text-subtle-foreground">
                  {stat.label}
                </span>
                <span
                  className={clsx(
                    "text-sm font-bold",
                    stat.className ?? "text-foreground",
                  )}
                >
                  {stat.value}
                </span>
              </div>
            ))}
            {/* Trade Button - Overridden padding and height to match ticker/address */}
            <CTAButton className="!px-6 !py-0 h-[38px] !text-sm flex items-center justify-center">
              Trade
            </CTAButton>
          </div>
        </div>
      </div>

      {/* Agents Carousel */}
      {apps.length > 0 ? (
        <div className="px-6 pt-6 pb-5 relative">
          {/* Navigation Buttons for Carousel */}
          <div className="absolute -top-6 right-6 flex gap-2 z-10">
            <button
              onClick={() => scrollByCard("prev")}
              disabled={!canScrollPrev}
              className="p-1.5 rounded-full border border-border hover:border-border-hover text-muted-foreground transition disabled:opacity-60 disabled:cursor-not-allowed bg-background"
              aria-label="Previous card"
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path
                  d="M15 19l-7-7 7-7"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
            </button>
            <button
              onClick={() => scrollByCard("next")}
              disabled={!canScrollNext}
              className="p-1.5 rounded-full border border-border hover:border-border-hover text-muted-foreground transition disabled:opacity-60 disabled:cursor-not-allowed bg-background"
              aria-label="Next card"
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path
                  d="M9 5l7 7-7 7"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
            </button>
          </div>

          {/* Cards Container */}
          <div
            ref={scrollRef}
            onMouseDown={handleMouseDown}
            onMouseUp={handleMouseUp}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            className="flex gap-4 overflow-x-auto scroll-smooth scrollbar-hide cursor-grab active:cursor-grabbing select-none"
            style={{
              scrollSnapType: "x mandatory",
              WebkitOverflowScrolling: "touch",
            }}
          >
            {apps.map((app) => (
              <div
                key={app.id || app.appName}
                data-card
                className="snap-start snap-always flex-shrink-0 w-full md:w-[calc(50%-8px)] lg:w-[calc(33.333%-10.66px)]"
                style={{ scrollSnapStop: "always" }}
              >
                <AppCard data={app} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="px-6 pb-6 mt-2">
          <div className="bg-background border border-border rounded-3xl py-8 text-center">
            <p className="text-muted-foreground text-sm">No agents yet</p>
          </div>
        </div>
      )}
    </div>
  );
}
