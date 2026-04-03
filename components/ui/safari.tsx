import { HTMLAttributes, ReactNode, useState } from "react";

const SAFARI_WIDTH = 1444;
const SAFARI_HEIGHT = 704;
const SCREEN_X = 2;
const SCREEN_Y = 62;
const SCREEN_WIDTH = 1440;
const SCREEN_HEIGHT = 680;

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

export interface SafariProps extends HTMLAttributes<HTMLDivElement> {
  url?: string;
  imageSrc?: string;
  videoSrc?: string;
  onCopy?: () => void;
  onOpen?: () => void;
  isCopied?: boolean;
  children?: ReactNode;
}

export function Safari({
  imageSrc,
  videoSrc,
  url,
  className,
  style,
  onCopy,
  onOpen,
  isCopied: externalIsCopied,
  children,
  ...props
}: SafariProps) {
  const [internalIsCopied, setInternalIsCopied] = useState(false);
  const isCopied = externalIsCopied ?? internalIsCopied;

  const hasVideo = !!videoSrc;
  const hasMedia = hasVideo || !!imageSrc || !!children;
  const OUTER_RX = 32;
  const INNER_RX = 30;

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
      className={`relative inline-block align-middle leading-none ${className ?? ""}`}
      style={{
        aspectRatio: `${SAFARI_WIDTH}/${SAFARI_HEIGHT}`,
        ...style,
      }}
      {...props}
    >
      <svg
        viewBox={`0 0 ${SAFARI_WIDTH} ${SAFARI_HEIGHT}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="absolute inset-0 z-10 size-full"
        style={{
          transform: "translateZ(0)",
          shapeRendering: "geometricPrecision",
          pointerEvents: "none",
        }}
      >
        <defs>
          <mask id="safariPunch" maskUnits="userSpaceOnUse">
            <rect
              x="0"
              y="0"
              width={SAFARI_WIDTH}
              height={SAFARI_HEIGHT}
              fill="white"
              rx={OUTER_RX}
            />
            <rect
              x="2"
              y="62"
              width="1440"
              height="840"
              rx={INNER_RX}
              fill="black"
            />
            <rect x="2" y="62" width="1440" height="40" fill="black" />
          </mask>
          <clipPath id="mediaClip">
            <rect
              x="0"
              y="0"
              width={SCREEN_WIDTH}
              height={SCREEN_HEIGHT + 22}
              rx={OUTER_RX}
            />
          </clipPath>

          {/* Silver gradients for light mode */}
          <linearGradient
            id="titleBarGrad"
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
            id="bodyGrad"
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

        {hasMedia && (
          <foreignObject
            x={SCREEN_X}
            y={SCREEN_Y}
            width={SCREEN_WIDTH}
            height={SCREEN_HEIGHT}
            clipPath="url(#mediaClip)"
            style={{ pointerEvents: "auto" }}
          >
            <div
              className="size-full overflow-hidden bg-background"
              style={{ borderRadius: `0px 0px 24px 24px` }}
            >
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
              ) : imageSrc ? (
                <img
                  src={imageSrc}
                  alt=""
                  className="block size-full object-cover object-top"
                />
              ) : null}
            </div>
          </foreignObject>
        )}

        <g
          mask={hasMedia ? "url(#safariPunch)" : undefined}
          style={{ pointerEvents: "none" }}
        >
          {/* Outer body — silver */}
          <rect
            x="0"
            y="0"
            width={SAFARI_WIDTH}
            height={SAFARI_HEIGHT}
            rx={OUTER_RX}
            fill="url(#bodyGrad)"
          />
          {/* Title bar — lighter silver */}
          <path
            d={`M0 ${OUTER_RX}C0 14.3269 14.3269 0 ${OUTER_RX} 0H${SAFARI_WIDTH - OUTER_RX}C${SAFARI_WIDTH - 14.3269} 0 ${SAFARI_WIDTH} 14.3269 ${SAFARI_WIDTH} ${OUTER_RX}V62H0V${OUTER_RX}Z`}
            fill="url(#titleBarGrad)"
          />
          <rect
            x="2"
            y="2"
            width="1440"
            height="59"
            rx={INNER_RX}
            fill="url(#titleBarGrad)"
          />

          {/* Traffic lights */}
          <circle cx="26" cy="30" r="6" fill="#FF5F57" />
          <circle cx="46" cy="30" r="6" fill="#FEBC2E" />
          <circle cx="66" cy="30" r="6" fill="#28C840" />

          {/* URL bar pill */}
          <rect
            x="343"
            y="13"
            width="758"
            height="36"
            rx="12"
            fill="#e0e0e0"
            stroke="#c4c4c4"
            strokeWidth="1"
          />
        </g>

        {/* Border */}
        <rect
          x="1.5"
          y="1.5"
          width={SAFARI_WIDTH - 3}
          height={SAFARI_HEIGHT - 3}
          rx={OUTER_RX - 1.5}
          fill="none"
          strokeWidth="1.5"
          stroke="#b8b8b8"
          style={{ pointerEvents: "none" }}
        />
        {/* Bottom lip accent */}
        <path
          d={`M${OUTER_RX} ${SAFARI_HEIGHT - 1.5} L${SAFARI_WIDTH - OUTER_RX} ${SAFARI_HEIGHT - 1.5}`}
          strokeWidth="1.5"
          stroke="#a8a8a8"
          style={{ pointerEvents: "none" }}
        />

        {/* URL bar interactive controls — same foreignObject position as original */}
        <foreignObject
          x="343"
          y="13"
          width="758"
          height="36"
          style={{ pointerEvents: "auto" }}
        >
          <div className="flex items-center justify-between h-full px-3 w-full group">
            <div className="flex-1 flex overflow-hidden px-4">
              <span
                className="text-[20px] text-[#555] font-title truncate select-all cursor-text mix-blend-luminosity"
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
      </svg>
    </div>
  );
}
