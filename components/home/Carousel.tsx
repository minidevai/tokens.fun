"use client";

import { useRef, useState, useEffect, type ReactNode } from "react";
import Card from "./Card";
import type { CardData } from "@/types/card";

interface CarouselProps {
  apps: CardData[];
  showVerifiedTick?: boolean;
  /** Optional pinned card rendered FIRST in the scroll row (e.g. a coming-soon entry). */
  leading?: ReactNode;
}

export default function Carousel({
  apps,
  showVerifiedTick = false,
  leading,
}: CarouselProps) {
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

  // Re-measure when the card set changes: a chain toggle swaps `apps` without
  // remounting this Carousel, so without this the arrow-visibility flags stay
  // stale — hiding the nav arrows on a genuinely scrollable row, or leaving
  // phantom arrows on a single-card row.
  useEffect(() => {
    checkScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps]);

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

  return (apps && apps.length > 0) || leading ? (
    <div className="relative">
      {/* Navigation Buttons — hidden when the row isn't scrollable (e.g. a single card),
          so a sparse Featured row doesn't show phantom greyed-out arrows. */}
      {(canScrollPrev || canScrollNext) && (
        <div className="absolute -top-16 right-0 flex gap-2 z-10">
        <button
          onClick={() => scrollByCard("prev")}
          disabled={!canScrollPrev}
          className="p-2 rounded-full border border-border transition hover:border-border-hover disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          aria-label="Previous card"
        >
          <svg width="20" height="20" viewBox="0 0 24 24">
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
          className="p-2 rounded-full border border-border transition hover:border-border-hover disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          aria-label="Next card"
        >
          <svg width="20" height="20" viewBox="0 0 24 24">
            <path
              d="M9 5l7 7-7 7"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
            />
          </svg>
        </button>
        </div>
      )}

      {/* Cards Container */}
      <div
        ref={scrollRef}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="flex gap-4 overflow-x-auto scroll-smooth scrollbar-hide cursor-grab active:cursor-grabbing select-none pb-4"
        style={{
          scrollSnapType: "x mandatory",
          WebkitOverflowScrolling: "touch",
        }}
      >
        {leading && (
          <div
            data-card
            className="snap-start snap-always flex-shrink-0 w-full md:w-[calc(50%-8px)] lg:w-[calc(33.333%-10.66px)]"
            style={{ scrollSnapStop: "always" }}
          >
            {leading}
          </div>
        )}
        {apps.map((app) => (
          <div
            key={app.id || app.appName}
            data-card
            /* Mobile: 1 card (w-full)
               Medium (768px+): 2 cards (50% - 8px gap)
               Large (1024px+): 3 cards (33.33% - 11px gap)
            */
            className="snap-start snap-always flex-shrink-0 w-full md:w-[calc(50%-8px)] lg:w-[calc(33.333%-10.66px)]"
            style={{ scrollSnapStop: "always" }}
          >
            <Card data={app} showVerifiedTick={showVerifiedTick} />
          </div>
        ))}
      </div>
    </div>
  ) : (
    <div className="text-center py-12 text-muted-foreground">
      <p>No tokens deployed yet. Deploy your first token to see it here!</p>
    </div>
  );
}
