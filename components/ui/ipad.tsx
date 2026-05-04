import { HTMLAttributes, ReactNode, useState } from "react";

const PAD = 4;
const DEV_W = 760;
const DEV_H = 1016;
const BEZEL = 32;

const SCREEN_X = PAD + BEZEL; // 36
const SCREEN_Y = PAD + BEZEL; // 36
const SCREEN_WIDTH = DEV_W - BEZEL * 2; // 696
const SCREEN_HEIGHT = DEV_H - BEZEL * 2; // 952

const BAR_HEIGHT = 56;
const OUTER_RX = 48;
const INNER_RX = 16;

const IPAD_WIDTH = DEV_W + PAD * 2; // 768
const IPAD_HEIGHT = DEV_H + PAD * 2; // 1024

const CopyIcon = () => (
  <svg
    className="w-5 h-5"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
    />
  </svg>
);

const ExternalIcon = () => (
  <svg
    className="w-5 h-5"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
    />
  </svg>
);

const CheckIcon = () => (
  <svg
    className="w-5 h-5 text-green-500"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M5 13l4 4L19 7"
    />
  </svg>
);

export interface IpadProps extends HTMLAttributes<HTMLDivElement> {
  url?: string;
  src?: string;
  videoSrc?: string;
  onCopy?: () => void;
  onOpen?: () => void;
  isCopied?: boolean;
  children?: ReactNode;
}

export function Ipad({
  src,
  videoSrc,
  url,
  className,
  style,
  onCopy,
  onOpen,
  isCopied: externalIsCopied,
  children,
  ...props
}: IpadProps) {
  const [internalIsCopied, setInternalIsCopied] = useState(false);
  const isCopied = externalIsCopied ?? internalIsCopied;

  const hasVideo = !!videoSrc;
  const hasMedia = hasVideo || !!src || !!children;
  const isInteractionDisabled = !url;

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (onCopy) {
      onCopy();
    } else if (url) {
      try {
        await navigator.clipboard.writeText(url);
        setInternalIsCopied(true);
        setTimeout(() => setInternalIsCopied(false), 2000);
      } catch (err) {
        console.error("Failed to copy:", err);
      }
    }
  };

  const handleOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    if (onOpen) {
      onOpen();
    } else if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div
      className={`relative inline-block w-full align-middle leading-none ${className ?? ""}`}
      style={{
        aspectRatio: `${IPAD_WIDTH}/${IPAD_HEIGHT}`,
        ...style,
      }}
      {...props}
    >
      <svg
        viewBox={`0 0 ${IPAD_WIDTH} ${IPAD_HEIGHT}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="absolute inset-0 size-full z-10"
        style={{ transform: "translateZ(0)", pointerEvents: "none" }}
      >
        <defs>
          <mask id="ipadPunch" maskUnits="userSpaceOnUse">
            {/* White outer bounds allows chassis to be visible */}
            <rect
              x={PAD}
              y={PAD}
              width={DEV_W}
              height={DEV_H}
              fill="white"
              rx={OUTER_RX}
            />
            {/* Black hole cuts through, allowing media via foreignObject underneath to show */}
            <rect
              x={SCREEN_X}
              y={SCREEN_Y}
              width={SCREEN_WIDTH}
              height={SCREEN_HEIGHT}
              rx={INNER_RX}
              fill="black"
            />
          </mask>

          <clipPath id="ipadSafariClip">
            {/* Clip path designed to only round the top corners for the Safari bar */}
            <rect
              x={SCREEN_X}
              y={SCREEN_Y}
              width={SCREEN_WIDTH}
              height={BAR_HEIGHT + INNER_RX}
              rx={INNER_RX}
            />
          </clipPath>

          {/* Prefixing IDs with `ipad` ensures no conflict with `safari.tsx` gradients globally */}
          <linearGradient
            id="ipadTitleBarGrad"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop offset="0%" stopColor="#f2f2f2" />
            <stop offset="100%" stopColor="#d9d9d9" />
          </linearGradient>
          <linearGradient
            id="ipadBodyGrad"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop offset="0%" stopColor="#e8e8e8" />
            <stop offset="100%" stopColor="#c8c8c8" />
          </linearGradient>
        </defs>

        {/* 2. Media Layer (Positioned behind the SVG chassis mask) */}
        {hasMedia && (
          <foreignObject
            x={SCREEN_X}
            y={url ? SCREEN_Y + BAR_HEIGHT : SCREEN_Y}
            width={SCREEN_WIDTH}
            height={url ? SCREEN_HEIGHT - BAR_HEIGHT : SCREEN_HEIGHT}
            style={{ pointerEvents: "auto" }}
          >
            <div className="size-full overflow-hidden bg-white dark:bg-zinc-950">
              {children ? (
                children
              ) : hasVideo ? (
                <video
                  className="block size-full object-cover"
                  src={videoSrc}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                />
              ) : src ? (
                <img
                  src={src}
                  alt=""
                  className="block size-full object-cover object-top"
                />
              ) : null}
            </div>
          </foreignObject>
        )}

        {/* 3. iPad Chassis (Punched perfectly for the screen to show through) */}
        <g mask="url(#ipadPunch)">
          <rect
            x={PAD}
            y={PAD}
            width={DEV_W}
            height={DEV_H}
            rx={OUTER_RX}
            fill="url(#ipadBodyGrad)"
          />
        </g>

        {/* 4. Details / Strokes / Camera Lens */}
        {/* Outer border */}
        <rect
          x={PAD + 1.5}
          y={PAD + 1.5}
          width={DEV_W - 3}
          height={DEV_H - 3}
          rx={OUTER_RX - 1.5}
          fill="none"
          stroke="#b8b8b8"
          strokeWidth="1.5"
        />
        {/* Inner screen bezel border */}
        <rect
          x={SCREEN_X}
          y={SCREEN_Y}
          width={SCREEN_WIDTH}
          height={SCREEN_HEIGHT}
          rx={INNER_RX}
          fill="none"
          stroke="#b8b8b8"
          strokeWidth="1.5"
        />

        {/* Front-facing camera */}
        <circle cx={IPAD_WIDTH / 2} cy={PAD + BEZEL / 2} r="5" fill="#444" />
        <circle cx={IPAD_WIDTH / 2} cy={PAD + BEZEL / 2} r="2" fill="#111" />

        {/* 5. Safari Top Chrome (Overlays the top chunk of the punched screen hole) */}
        {url && (
          <g clipPath="url(#ipadSafariClip)">
            {/* Safari Chrome Gradient Background */}
            <rect
              x={SCREEN_X}
              y={SCREEN_Y}
              width={SCREEN_WIDTH}
              height={BAR_HEIGHT}
              fill="url(#ipadTitleBarGrad)"
            />

            {/* Inner URL Pill Stroke/Fill */}
            <rect
              x={SCREEN_X + 0}
              y={SCREEN_Y + 0}
              width={SCREEN_WIDTH - 0}
              height={48}
              rx="14"
              fill="#e0e0e0"
              stroke="#c4c4c4"
              strokeWidth="0.5"
            />

            {/* Bottom Divider Line */}
            <line
              x1={SCREEN_X}
              y1={SCREEN_Y + BAR_HEIGHT}
              x2={SCREEN_X + SCREEN_WIDTH}
              y2={SCREEN_Y + BAR_HEIGHT}
              stroke="#c4c4c4"
              strokeWidth="1"
            />
          </g>
        )}

        {/* 6. Safari UI Interactive Action Buttons (HTML) */}
        {url && (
          <foreignObject
            x={SCREEN_X + 16}
            y={SCREEN_Y + 10}
            width={SCREEN_WIDTH - 32}
            height={36}
            style={{ pointerEvents: "auto" }}
          >
            <div className="flex items-center justify-between h-full px-3 w-full group">
              <div className="flex-1 flex overflow-hidden px-4">
                <span
                  className="text-[24px] text-[#555] font-title truncate select-all cursor-text mix-blend-luminosity"
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {url}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  disabled={isInteractionDisabled}
                  onClick={handleCopy}
                  className={`p-1.5 transition-colors rounded-md ${
                    isInteractionDisabled
                      ? "opacity-30 cursor-not-allowed"
                      : "text-[#666] hover:text-[#222] hover:bg-black/10"
                  }`}
                  title={isInteractionDisabled ? "" : "Copy URL"}
                >
                  {isCopied ? <CheckIcon /> : <CopyIcon />}
                </button>
                <button
                  disabled={isInteractionDisabled}
                  onClick={handleOpen}
                  className={`p-1.5 transition-colors rounded-md ${
                    isInteractionDisabled
                      ? "opacity-30 cursor-not-allowed"
                      : "text-[#666] hover:text-[#222] hover:bg-black/10"
                  }`}
                  title={isInteractionDisabled ? "" : "Open in new tab"}
                >
                  <ExternalIcon />
                </button>
              </div>
            </div>
          </foreignObject>
        )}
      </svg>
    </div>
  );
}
