"use client";

import { FaXTwitter } from "react-icons/fa6";
import { SiFarcaster } from "react-icons/si";

export interface CreatorProfile {
  /** Verified handle, without a leading @. */
  handle: string;
  platform: "twitter" | "farcaster";
  avatarUrl?: string | null;
}

/**
 * "Created by @handle" chip with an on-hover profile card (avatar, handle,
 * platform label, View Profile). Reuses the look of the social hover cards in
 * CoinDetailsPage so attribution is a rich, clickable identity rather than flat
 * text. Only rendered for a verified social handle — never for a bare address,
 * so it can't misattribute a fee-recipient wallet as the creator.
 */
export default function CreatorProfileChip({ handle, platform, avatarUrl }: CreatorProfile) {
  const clean = handle.replace(/^@+/, "");
  const isFarcaster = platform === "farcaster";
  const profileUrl = isFarcaster
    ? `https://warpcast.com/${clean}`
    : `https://x.com/${clean}`;
  const platformLabel = isFarcaster ? "Farcaster Creator" : "X Creator";

  const Avatar = ({ size }: { size: string }) => (
    <span className={`block ${size} overflow-hidden rounded-full border border-white/40 bg-gray-300`}>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt={clean} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-gray-400 to-gray-600 text-white text-[9px] font-bold">
          {clean.charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  );

  return (
    <div className="group relative">
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-secondary cursor-default">
        <span className="text-sm text-muted-foreground">Created by</span>
        <span className="relative flex-shrink-0">
          <Avatar size="h-5 w-5" />
          <span className="absolute -top-1 -right-1.5 flex items-center justify-center rounded-full p-0.5 shadow-sm bg-black">
            {isFarcaster ? (
              <SiFarcaster className="w-2 h-2 text-white" />
            ) : (
              <FaXTwitter className="w-2 h-2 text-white" />
            )}
          </span>
        </span>
        <span className="text-sm font-medium text-foreground">@{clean}</span>
      </div>

      {/* Hover card */}
      <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 absolute top-full left-0 mt-3 w-56 p-4 bg-background border border-border rounded-2xl shadow-2xl transition-all duration-200 z-50">
        <div className="flex flex-col items-center text-center gap-2">
          <Avatar size="h-16 w-16" />
          <div>
            <p className="text-sm font-bold text-foreground">@{clean}</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">
              {platformLabel}
            </p>
          </div>
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2 bg-foreground text-background text-xs rounded-full font-bold hover:opacity-80 transition-colors text-center"
          >
            View Profile
          </a>
        </div>
        <div className="absolute -top-1 left-6 w-3 h-3 bg-background border-t border-l border-border rotate-45" />
      </div>
    </div>
  );
}
