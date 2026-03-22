"use client";

import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1"
);

interface AppPreviewLogsProps {
  volume24h: number;
  isCompleted?: boolean;
  hasPreview?: boolean;
}

type StageStatus = "done" | "active" | "pending";

interface Stage {
  text: string;
  status: StageStatus;
  note?: string;
}

export default function AppPreviewLogs({
  volume24h,
  isCompleted = false,
  hasPreview = false,
}: AppPreviewLogsProps) {
  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  const stages: Stage[] = [
    {
      text: "Hit the volume target",
      status: volumeMet ? "done" : "active",
      note: !volumeMet
        ? `$${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)} 24h volume`
        : undefined,
    },
    {
      text: "Building your app",
      status: !volumeMet ? "pending" : hasPreview || isCompleted ? "done" : "active",
    },
    {
      text: "Preview deployment",
      status: !volumeMet ? "pending" : isCompleted ? "done" : hasPreview ? "done" : "pending",
    },
    {
      text: "Final deployment",
      status: !volumeMet ? "pending" : isCompleted ? "done" : hasPreview ? "active" : "pending",
    },
  ];

  const completedCount = stages.filter((s) => s.status === "done").length;
  const progressPercent = !volumeMet
    ? Math.min(5, (volume24h / VOLUME_THRESHOLD) * 100)
    : Math.round((completedCount / stages.length) * 100);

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
      : `${completedCount} / ${stages.length} Steps`;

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
            {stages.map((stage, idx) => (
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
                  {stage.note && (
                    <span className="text-xs text-text-muted mt-0.5">{stage.note}</span>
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
          <span className="text-xs font-medium text-text-muted">{stepLabel}</span>
        </div>

        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-200/50">
          <div
            className="h-full bg-green-500 rounded-full transition-all duration-700 ease-in-out"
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
