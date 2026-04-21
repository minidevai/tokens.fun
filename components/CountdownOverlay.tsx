"use client";

import React, { useState, useEffect } from "react";

const TARGET_DATE = new Date("2026-03-25T21:30:00").getTime();

export default function CountdownOverlay({
  children,
}: {
  children: React.ReactNode;
}) {
  // Target date is already past — skip all timer logic and render children directly
  if (Date.now() > TARGET_DATE) {
    return (
      <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
        <div className="p-4 sm:p-8">{children}</div>
      </div>
    );
  }
  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  } | null>(null);
  const [isLocked, setIsLocked] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const distance = TARGET_DATE - now;

      if (distance < 0) {
        setIsLocked(false);
        clearInterval(timer);
      } else {
        setTimeLeft({
          days: Math.floor(distance / (1000 * 60 * 60 * 24)),
          hours: Math.floor(
            (distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
          ),
          minutes: Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60)),
          seconds: Math.floor((distance % (1000 * 60)) / 1000),
        });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    /* We keep the theme's border and background here */
    <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
      {isLocked && timeLeft && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-bg/60 backdrop-blur-md">
          <div className="p-6 rounded-[2rem] border border-border bg-bg/80 shadow-lg text-center mx-4">
            <h3 className="text-xl md:text-2xl font-bold mb-4">
              Leaderboard Unlocks In
            </h3>
            <div className="flex gap-4 md:gap-6 justify-center">
              {[
                { label: "Days", value: timeLeft.days },
                { label: "Hours", value: timeLeft.hours },
                { label: "Mins", value: timeLeft.minutes },
                { label: "Secs", value: timeLeft.seconds },
              ].map((unit, index, arr) => (
                <React.Fragment key={unit.label}>
                  <div className="flex flex-col items-center">
                    <span className="text-3xl md:text-4xl font-mono font-bold">
                      {unit.value.toString().padStart(2, "0")}
                    </span>
                    <span className="text-xs md:text-sm uppercase tracking-wider opacity-70">
                      {unit.label}
                    </span>
                  </div>
                  {index < arr.length - 1 && (
                    <span className="text-3xl md:text-4xl font-bold opacity-50">
                      :
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* The leaderboard content sits inside the border container */}
      <div className="p-4 sm:p-8">{children}</div>
    </div>
  );
}
