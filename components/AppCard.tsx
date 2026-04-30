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
  imageUrl?: string;
}

type Props = {
  data: AppCardData;
  className?: string;
};

export default function AppCard({ data, className = "" }: Props) {
  const { appName, description, revenue, previewUrl, isLocked, imageUrl } =
    data;

  const handlePreview = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isLocked && previewUrl) {
      window.open(previewUrl, "_blank", "noopener");
    }
  };

  return (
    <article
      className={clsx(
        "group w-full bg-background border border-border p-6 rounded-[3rem] transition-all duration-300 hover:border-border-hover flex flex-col justify-between min-h-[220px]",
        !isLocked && previewUrl ? "cursor-pointer" : "",
        className,
      )}
      onClick={!isLocked && previewUrl ? handlePreview : undefined}
    >
      <div>
        {/* Top Section: Identity (Horizontal Layout) */}
        <div className="flex gap-4 mb-5">
          {/* Framed Image */}
          <div className="relative w-[94px] h-[94px] shrink-0 border border-border rounded-3xl overflow-hidden bg-background group-hover:border-primary/20 transition-colors">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={appName}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200" />
            )}
          </div>

          <div className="flex flex-col justify-center min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold text-foreground truncate">
                {appName}
              </h2>
            </div>

            {/* Description */}
            {description && (
              <p className="text-muted-foreground text-xs mt-1 leading-snug line-clamp-2">
                {description}
              </p>
            )}

            {/* Revenue Section */}
            <div className="mt-1.5">
              <div className="flex flex-row gap-1 items-center">
                <div className="text-xs font-bold uppercase text-gray-400 truncate">
                  Revenue:
                </div>
                <div className="text-base mb-0.5 font-bold truncate flex items-center bg-gradient-to-br from-green-400 via-green-500 to-green-700 bg-clip-text text-transparent">
                  {revenue ?? "$0"}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Preview Button */}
        <button
          onClick={handlePreview}
          className={clsx(
            "w-full py-4 rounded-full text-base font-bold transition-all duration-200 flex items-center justify-center gap-2",
            isLocked
              ? "bg-gray-100 text-muted-foreground cursor-not-allowed"
              : "bg-primary text-primary-foreground",
          )}
        >
          {isLocked && (
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
                clipRule="evenodd"
              />
            </svg>
          )}
          {isLocked ? "Members access" : "Preview"}
        </button>
      </div>
    </article>
  );
}
