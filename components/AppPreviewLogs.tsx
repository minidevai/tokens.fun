"use client";

import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1"
);

// Fallback label list for stages we haven't seen real names for yet
const STAGE_LABELS = [
  "Analyzing your requirements",
  "Setting up project structure",
  "Installing dependencies",
  "Writing application code",
  "Creating UI components",
  "Configuring build tools",
  "Running tests & validation",
  "Deploying to production",
];

interface BuildStatus {
  status: string;
  stageIndex: number;
  totalStages: number;
  stageName: string;
}

interface AppPreviewLogsProps {
  volume24h: number;
  buildStatus?: BuildStatus | null;
  stageHistory?: Record<number, string>;
}

export default function AppPreviewLogs({
  volume24h,
  buildStatus,
  stageHistory = {},
}: AppPreviewLogsProps) {
  const volumeMet = volume24h >= VOLUME_THRESHOLD;
  const isCompleted = buildStatus?.status === "completed";
  const totalStages = buildStatus?.totalStages ?? 0;
  const currentStageIndex = buildStatus?.stageIndex ?? -1;

  // Build the display list for build stages:
  // - Completed steps: use accumulated stageHistory (real names) or fallback label
  // - Active step: use real stageName from API
  // - Future steps: use hardcoded STAGE_LABELS or "Step N"
  const stages = Array.from({ length: totalStages }, (_, i) => {
    if (!isCompleted && i === currentStageIndex) return buildStatus!.stageName;
    return stageHistory[i] ?? STAGE_LABELS[i] ?? `Step ${i + 1}`;
  });

  const progressPercent = !volumeMet
    ? Math.min(5, (volume24h / VOLUME_THRESHOLD) * 100)
    : isCompleted
      ? 100
      : buildStatus
        ? Math.round(((currentStageIndex + 1) / totalStages) * 100)
        : 5;

  const stepLabel = !volumeMet
    ? `$${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)}`
    : isCompleted
      ? "Complete"
      : buildStatus
        ? `${currentStageIndex + 1} / ${totalStages} Steps`
        : "Starting...";

  const statusLabel = !volumeMet
    ? "Idea"
    : isCompleted
      ? "App Ready!"
      : buildStatus
        ? "Building App..."
        : "Queued";

  const currentDescription = !volumeMet
    ? "Hit the volume target and your app gets built."
    : isCompleted
      ? "Your app is live. Loading preview..."
      : buildStatus
        ? buildStatus.stageName
        : "Build is queued and will start shortly...";

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* Steps Timeline */}
      <div className="flex-1 overflow-y-auto pt-0 p-8 scrollbar-hide">
        <div className="relative space-y-8">
          <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-border z-0" />

          <div className="space-y-8">
            {/* Step 0: Volume gate — always first */}
            <div className="relative flex items-start gap-4 z-10">
              <div className="flex-shrink-0 mt-0.5 bg-bg ring-4 ring-bg">
                {volumeMet ? (
                  <FaCheckCircle className="w-4 h-4 text-green-500" />
                ) : (
                  <div className="relative flex items-center justify-center">
                    <div className="absolute w-4 h-4 bg-green-500/20 rounded-full animate-ping" />
                    <FaCircleNotch className="w-4 h-4 text-green-500 animate-spin" />
                  </div>
                )}
              </div>
              <div className="flex flex-col -mt-1 flex-1">
                <span
                  className={`text-sm transition-all duration-300 ${
                    volumeMet
                      ? "text-text-muted line-through decoration-border"
                      : "font-bold text-text"
                  }`}
                >
                  Hit the volume target
                </span>
                {!volumeMet && (
                  <span className="text-xs text-text-muted mt-0.5">
                    ${volume24h.toFixed(2)} / ${VOLUME_THRESHOLD.toFixed(2)} 24h volume
                  </span>
                )}
              </div>
            </div>

            {/* Build stages — shown once volume is met */}
            {volumeMet &&
              (stages.length > 0 ? (
                stages.map((stageText, idx) => {
                  const isFinished = isCompleted || idx < currentStageIndex;
                  const isActive = !isCompleted && idx === currentStageIndex;

                  return (
                    <div key={idx} className="relative flex items-start gap-4 z-10">
                      <div className="flex-shrink-0 mt-0.5 bg-bg ring-4 ring-bg">
                        {isFinished ? (
                          <FaCheckCircle className="w-4 h-4 text-green-500" />
                        ) : isActive ? (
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
                            isActive
                              ? "font-bold text-text"
                              : isFinished
                                ? "text-text-muted line-through decoration-border"
                                : "text-text-muted/50"
                          }`}
                        >
                          {stageText}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                // Volume met but no stage data yet — queued
                <div className="relative flex items-start gap-4 z-10">
                  <div className="flex-shrink-0 mt-0.5 bg-bg ring-4 ring-bg">
                    <div className="relative flex items-center justify-center">
                      <div className="absolute w-4 h-4 bg-green-500/20 rounded-full animate-ping" />
                      <FaCircleNotch className="w-4 h-4 text-green-500/60 animate-spin" />
                    </div>
                  </div>
                  <div className="flex flex-col -mt-1 flex-1">
                    <span className="text-sm font-bold text-text">Queued for build</span>
                    <span className="text-xs text-text-muted mt-0.5">
                      Waiting for a builder to pick this up...
                    </span>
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

        <p className="text-xs text-text-muted mt-3">{currentDescription}</p>
      </div>
    </div>
  );
}
