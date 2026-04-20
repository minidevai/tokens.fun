"use client";

import React from "react";
import clsx from "clsx";

export interface AppCardData {
  id: string;
  appName: string;
  description?: string;
  revenue?: string;
  previewUrl?: string;
  isLocked?: boolean;
}

type Props = {
  data: AppCardData;
  className?: string;
};

export default function AppCard({ data, className = "" }: Props) {
  const { appName, description, revenue, previewUrl, isLocked } = data;

  const handlePreview = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isLocked && previewUrl) {
      window.open(previewUrl, "_blank", "noopener");
    }
  };

  return (
    <article
      className={clsx(
        "flex flex-col items-center justify-between bg-bg border border-border rounded-[2rem] p-6 min-h-[220px] w-full select-none",
        className,
      )}
    >
      {/* App Name */}
      <h3 className="text-text font-bold text-lg text-center leading-tight line-clamp-2 mb-4">
        {appName}
      </h3>

      {/* Description */}
      {description && (
        <p className="text-text-muted text-xs text-center leading-snug line-clamp-2 mb-4 px-2">
          {description}
        </p>
      )}

      {/* Revenue Stat */}
      <div className="flex flex-col items-center gap-1 mb-5">
        <span className="text-[10px] font-bold uppercase text-text-subtle">
          Revenue
        </span>
        <span className="text-2xl bg-gradient-to-br from-success-500 via-success-600 to-success-700 bg-clip-text text-transparent font-bold">
          {revenue ?? "$0"}
        </span>
      </div>

      {/* Preview / Access Button */}
      <button
        onClick={handlePreview}
        className={clsx(
          "w-full py-3 rounded-full text-sm font-bold transition-all duration-200 flex items-center justify-center gap-2",
          isLocked
            ? "bg-bg-tertiary text-text-muted cursor-not-allowed"
            : "bg-primary hover:bg-primary/90 active:scale-[0.98] text-white cursor-pointer",
        )}
      >
        {isLocked && (
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
              clipRule="evenodd"
            />
          </svg>
        )}
        {isLocked ? "Members access" : "Preview"}
      </button>
    </article>
  );
}
