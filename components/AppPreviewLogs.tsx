"use client";

import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

const VOLUME_THRESHOLD = 1.0;

interface BuildStatus {
  status: string;
  stageIndex: number;
  totalStages: number;
  stageName: string;
}

interface AppPreviewLogsProps {
  volume24h: number;
  buildStatus?: BuildStatus | null;
}

export default function AppPreviewLogs({ volume24h, buildStatus }: AppPreviewLogsProps) {
  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  // Build the stage list: volume-gate step first, then real build stages
  // Volume gate step is always shown
  const volumeStage = { text: "Hit the volume target", icon: "📈" };

  // Real stages from minidev (only relevant once volume is met and polling started)
  const buildStages: string[] = buildStatus
    ? Array.from({ length: buildStatus.totalStages }, (_, i) => {
        if (i === buildStatus.stageIndex) return buildStatus.stageName;
        return `Stage ${i + 1}`;
      })
    : [];

  // Progress bar values
  const progressPercent = !volumeMet
    ? Math.min(5, (volume24h / VOLUME_THRESHOLD) * 100) // tiny hint while waiting
    : buildStatus
      ? ((buildStatus.stageIndex + 1) / buildStatus.totalStages) * 100
      : 5; // volume met but build not started yet — keep a sliver

  const stepLabel = !volumeMet
    ? `$${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)}`
    : buildStatus
      ? `${buildStatus.stageIndex + 1} / ${buildStatus.totalStages} Steps`
      : "Starting...";

  const statusLabel = !volumeMet
    ? "Idea"
    : buildStatus
      ? "Building App..."
      : "Queued";

  const currentDescription = !volumeMet
    ? "Hit the volume target and your app gets built."
    : buildStatus
      ? `Currently: ${buildStatus.stageName}`
      : "Build is queued and will start shortly...";

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* Steps Timeline */}
      <div className="flex-1 overflow-y-auto pt-0 p-8 scrollbar-hide">
        <div className="relative space-y-8">
          <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-border z-0" />

          <div className="space-y-8">
            {/* Volume gate step — always first */}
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
                  {volumeStage.text}
                </span>
              </div>
            </div>

            {/* Build stages — only shown once volume is met */}
            {volumeMet &&
              (buildStages.length > 0 ? (
                buildStages.map((stageText, idx) => {
                  const isFinished = idx < buildStatus!.stageIndex;
                  const isActive = idx === buildStatus!.stageIndex;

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
                // Volume met but no build status yet — show a single queued indicator
                <div className="relative flex items-start gap-4 z-10">
                  <div className="flex-shrink-0 mt-0.5 bg-bg ring-4 ring-bg">
                    <FaCircleNotch className="w-4 h-4 text-text-muted/40 animate-spin" />
                  </div>
                  <div className="flex flex-col -mt-1 flex-1">
                    <span className="text-sm text-text-muted/50">Waiting for build to start...</span>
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
