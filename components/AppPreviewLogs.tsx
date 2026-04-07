"use client";

import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1",
);

interface AppPreviewLogsProps {
  volume24h: number;
  isCompleted?: boolean;
  hasPreview?: boolean;
  setupUrl?: string;
  onGoLive?: () => void;
  isDeploying?: boolean;
}

type StageStatus = "done" | "active" | "pending";

interface Stage {
  text: string;
  status: StageStatus;
  note?: string;
  actionLabel?: string;
  hidden?: boolean;
}

export default function AppPreviewLogs({
  volume24h,
  isCompleted = false,
  hasPreview = false,
  setupUrl,
  onGoLive,
  isDeploying = false,
}: AppPreviewLogsProps) {
  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  // Go live step is active once preview is deployed and final deploy isn't done yet
  const needsConfigure = (hasPreview || !!setupUrl) && !isCompleted;

  const stages: Stage[] = [
    {
      text: "Hit the volume target",
      status: volumeMet ? "done" : "active",
      note: !volumeMet
        ? `$${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)} 24h volume`
        : undefined,
      hidden: true,
    },
    {
      text: "Building your app",
      status: !volumeMet
        ? "pending"
        : hasPreview || isCompleted
          ? "done"
          : "active",
    },
    {
      text: "Preview deployment",
      status: !volumeMet
        ? "pending"
        : isCompleted
          ? "done"
          : hasPreview
            ? "done"
            : "pending",
    },
    {
      text: isDeploying ? "Deploying your app…" : "Go live",
      status: !volumeMet
        ? "pending"
        : isCompleted
          ? "done"
          : needsConfigure || isDeploying
            ? "active"
            : "pending",
      actionLabel: "Go Live",
    },
    {
      text: "Final deployment",
      status: !volumeMet ? "pending" : isCompleted ? "done" : "pending",
    },
  ];

  const visibleStages = stages.filter((s) => !s.hidden);
  const completedCount = visibleStages.filter((s) => s.status === "done").length;
  const progressPercent = !volumeMet
    ? Math.min(5, (volume24h / VOLUME_THRESHOLD) * 100)
    : Math.round((completedCount / visibleStages.length) * 100);

  const statusLabel = !volumeMet
    ? "Idea"
    : isCompleted
      ? "App Ready!"
      : hasPreview
        ? "Preview Live"
        : "Building App...";

  const stepLabel = !volumeMet
    ? `$${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)}`
    : isCompleted
      ? "Complete"
      : `${completedCount} / ${visibleStages.length} Steps`;

  const description = !volumeMet
    ? "Hit the volume target and your app gets built."
    : isCompleted
      ? "Your app is live. Loading preview..."
      : hasPreview
        ? "Preview is live — finalizing deployment..."
        : "Your app is being built. Hang tight...";

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* Steps Timeline */}
      <div className="flex-1 overflow-y-auto pt-0 p-8 scrollbar-hide">
        <div className="relative space-y-8">
          <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-border z-0" />

          <div className="space-y-8">
            {stages.filter((s) => !s.hidden).map((stage, idx) => (
              <div key={idx} className="relative flex items-start gap-4 z-10">
                <div className="flex-shrink-0 mt-0.5 bg-bg ring-4 ring-bg">
                  {stage.status === "done" ? (
                    <FaCheckCircle className="w-4 h-4 text-green-500" />
                  ) : stage.status === "active" ? (
                    <div className="relative flex items-center justify-center">
                      <div className="absolute w-4 h-4 bg-green-500/20 rounded-full animate-ping" />
                      <FaCircleNotch className="w-4 h-4 text-green-500 animate-spin" />
                    </div>
                  ) : (
                    <div className="w-3.5 h-3.5 rounded-full border-2 border-border ml-[1px]" />
                  )}
                </div>

                <div className="flex flex-col -mt-1 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm transition-all duration-300 ${
                        stage.status === "active"
                          ? "font-bold text-text"
                          : stage.status === "done"
                            ? "text-text-muted line-through decoration-border"
                            : "text-text-muted/50"
                      }`}
                    >
                      {stage.text}
                    </span>
                    {stage.actionLabel && stage.status === "active" && onGoLive && (
                      <button
                        type="button"
                        onClick={onGoLive}
                        className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-primary text-white rounded-full hover:bg-primary/90 transition-colors whitespace-nowrap"
                      >
                        {stage.actionLabel}
                      </button>
                    )}
                  </div>
                  {stage.note && (
                    <span className="text-xs text-text-muted mt-0.5">
                      {stage.note}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="font-semibold text-text text-sm">{statusLabel}</span>
          <span className="text-xs font-medium text-text-muted">
            {stepLabel}
          </span>
        </div>

        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-200/50">
          <div
            className="h-full bg-green-500 rounded-full transition-all duration-700 ease-in-out animate-dots"
            style={{
              width: `${progressPercent}%`,
              backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.4) 20%, transparent 20%)`,
              backgroundSize: "15px 100%",
            }}
          />
        </div>

        <p className="text-xs text-text-muted mt-3">{description}</p>
      </div>
    </div>
  );
}
