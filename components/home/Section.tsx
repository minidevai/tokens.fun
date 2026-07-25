"use client";

import React from "react";
import type { CardData } from "@/types/card";
import Carousel from "./Carousel";

interface SectionProps {
  title: React.ReactNode;
  apps: CardData[];
  showVerifiedTick?: boolean;
  /** Optional pinned card rendered first in the carousel (e.g. a coming-soon entry). */
  leading?: React.ReactNode;
}

export default function Section({
  title,
  apps,
  showVerifiedTick = false,
  leading,
}: SectionProps) {
  return (
    <section className="w-full flex justify-center pb-8 pt-4 lg:pb-12 bg-background">
      <div className="w-full max-w-7xl px-4 lg:px-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            {typeof title === "string" ? (
              <h3 className="text-2xl md:text-3xl font-bold font-funnel-display text-foreground">
                {title}
              </h3>
            ) : (
              title
            )}
          </div>
        </div>
        {/* Carousel */}
        <Carousel apps={apps} showVerifiedTick={showVerifiedTick} leading={leading} />
      </div>
    </section>
  );
}
