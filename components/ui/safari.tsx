import type { HTMLAttributes } from "react";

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
}

export function Safari({
  imageSrc,
  videoSrc,
  url,
  className,
  style,
  onCopy,
  onOpen,
  isCopied,
  ...props
}: SafariProps) {
  const hasVideo = !!videoSrc;
  const hasMedia = hasVideo || !!imageSrc;
  const OUTER_RX = 32;
  const INNER_RX = 30;

  // Logic to determine if buttons should be disabled
  const isInteractionDisabled = !url;

  return (
    <div
      className={`relative inline-block w-full align-middle leading-none ${className ?? ""}`}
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
            <rect x="0" y="0" width="1440" height="840" rx={INNER_RX} />
          </clipPath>
        </defs>

        {hasMedia && (
          <foreignObject
            x={SCREEN_X}
            y={SCREEN_Y}
            width={SCREEN_WIDTH}
            height={SCREEN_HEIGHT}
            clipPath="url(#mediaClip)"
          >
            <div
              className="size-full overflow-hidden"
              style={{ borderRadius: `${INNER_RX}px` }}
            >
              {hasVideo ? (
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

        <g mask={hasMedia ? "url(#safariPunch)" : undefined}>
          <rect
            x="0"
            y="0"
            width={SAFARI_WIDTH}
            height={SAFARI_HEIGHT}
            rx={OUTER_RX}
            className="fill-[#404040]"
          />
          <path
            d={`M0 ${OUTER_RX}C0 14.3269 14.3269 0 ${OUTER_RX} 0H${SAFARI_WIDTH - OUTER_RX}C${SAFARI_WIDTH - 14.3269} 0 ${SAFARI_WIDTH} 14.3269 ${SAFARI_WIDTH} ${OUTER_RX}V62H0V${OUTER_RX}Z`}
            className="fill-[#262626]"
          />
          <rect
            x="2"
            y="2"
            width="1440"
            height="59"
            rx={INNER_RX}
            className="dark:fill-[#262626]"
          />
          <circle cx="26" cy="30" r="6" fill="#FF5F57" />
          <circle cx="46" cy="30" r="6" fill="#FEBC2E" />
          <circle cx="66" cy="30" r="6" fill="#28C840" />
          <rect
            x="343"
            y="13"
            width="758"
            height="36"
            rx="12"
            className="fill-[#404040]"
          />
        </g>

        <rect
          x="1"
          y="1"
          width={SAFARI_WIDTH - 2}
          height={SAFARI_HEIGHT - 2}
          rx={OUTER_RX - 1}
          fill="none"
          strokeWidth="2"
          className="stroke-black/10"
          style={{ vectorEffect: "non-scaling-stroke" }}
        />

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
                className="text-[20px] text-[#A3A3A3] font-sans truncate select-all cursor-text mix-blend-luminosity"
                onMouseDown={(e) => e.stopPropagation()} // Prevent SVG event hijacking
              >
                {url}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                disabled={isInteractionDisabled}
                onClick={(e) => {
                  e.preventDefault();
                  onCopy?.();
                }}
                className={`p-1.5 transition-colors rounded-md ${
                  isInteractionDisabled
                    ? "opacity-30 cursor-not-allowed"
                    : "text-[#A3A3A3] hover:text-white hover:bg-white/10"
                }`}
                title={isInteractionDisabled ? "" : "Copy URL"}
              >
                {isCopied ? <CheckIcon /> : <CopyIcon />}
              </button>
              <button
                disabled={isInteractionDisabled}
                onClick={(e) => {
                  e.preventDefault();
                  onOpen?.();
                }}
                className={`p-1.5 transition-colors rounded-md ${
                  isInteractionDisabled
                    ? "opacity-30 cursor-not-allowed"
                    : "text-[#A3A3A3] hover:text-white hover:bg-white/10"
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
