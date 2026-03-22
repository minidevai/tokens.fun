"use client";

import { useState, useEffect } from "react";
import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1"
);

const STAGES = [
  { text: "Hit the volume target" },
  { text: "Analyzing your requirements" },
  { text: "Setting up project structure" },
  { text: "Installing dependencies" },
  { text: "Writing application code" },
  { text: "Creating UI components" },
  { text: "Configuring build tools" },
  { text: "Running tests & validation" },
  { text: "Deploying preview" },   // idx 8 — previewUrl available after this
  { text: "Final deployment" },    // idx 9 — appUrl available after this
];

const PREVIEW_STAGE_IDX = 8;
const FINAL_STAGE_IDX = 9;

const STAGE_DURATION = 5000;

interface AppPreviewLogsProps {
  volume24h: number;
  isCompleted?: boolean;
  hasPreview?: boolean;
  stageHistory?: Record<number, string>;
}

export default function AppPreviewLogs({
  volume24h,
  isCompleted = false,
  hasPreview = false,
  stageHistory = {},
}: AppPreviewLogsProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  useEffect(() => {
    if (!volumeMet) {
      setCurrentStep(0);
      return;
    }

    if (isCompleted) {
      setCurrentStep(STAGES.length - 1);
      return;
    }

    if (currentStep === 0) setCurrentStep(1);

    const interval = setInterval(() => {
      setCurrentStep((prev) => {
        // If preview is ready, advance at least to the "Deploying preview" step
        const minStep = hasPreview ? STAGES.length - 2 : prev;
        const next = Math.max(minStep, prev + 1);
        // Hold on last stage until fully completed
        return Math.min(next, STAGES.length - 1);
      });
    }, STAGE_DURATION);

    return () => clearInterval(interval);
  }, [volumeMet, isCompleted, hasPreview]);

  // When preview becomes available, jump to at least the preview step
  useEffect(() => {
    if (hasPreview && !isCompleted) {
      setCurrentStep((prev) => Math.max(prev, STAGES.length - 2));
    }
  }, [hasPreview, isCompleted]);

  // When completed, jump to last step
  useEffect(() => {
    if (isCompleted) {
      setCurrentStep(STAGES.length - 1);
    }
  }, [isCompleted]);

  const progressPercent = !volumeMet
    ? Math.min(5, (volume24h / VOLUME_THRESHOLD) * 100)
    : isCompleted
      ? 100
      : Math.round(((currentStep + 1) / STAGES.length) * 100);

  const statusLabel = !volumeMet
    ? "Idea"
    : isCompleted
      ? "App Ready!"
      : hasPreview
        ? "Preview Live..."
        : "Building App...";

  const stepLabel = !volumeMet
    ? `$${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)}`
    : isCompleted
      ? "Complete"
      : `${currentStep + 1} / ${STAGES.length} Steps`;

  const currentStageText = stageHistory[currentStep] ?? STAGES[currentStep]?.text ?? "";

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* Steps Timeline */}
      <div className="flex-1 overflow-y-auto pt-0 p-8 scrollbar-hide">
        <div className="relative space-y-8">
          <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-border z-0" />

          <div className="space-y-8">
            {STAGES.map((stage, idx) => {
              const isFinished =
                isCompleted || idx < currentStep || (idx === 0 && volumeMet);
              const isActive = !isCompleted && idx === currentStep;
              const stageText = stageHistory[idx] ?? stage.text;

              return (
                <div key={idx}>
                  <div className="relative flex items-start gap-4 z-10">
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
                      {idx === 0 && !volumeMet && (
                        <span className="text-xs text-text-muted mt-0.5">
                          ${volume24h.toFixed(2)} / ${VOLUME_THRESHOLD.toFixed(2)} 24h volume
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Preview Live marker — shown between preview and final stage */}
                  {idx === PREVIEW_STAGE_IDX && hasPreview && (
                    <div className="relative flex items-center gap-3 z-10 mt-4">
                      <div className="flex-shrink-0 w-4 flex justify-center">
                        <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
                      </div>
                      <span className="text-xs font-semibold text-yellow-500">
                        Preview Live — finalizing...
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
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

        <p className="text-xs text-text-muted mt-3">
          {!volumeMet
            ? "Hit the volume target and your app gets built."
            : isCompleted
              ? "Your app is live. Loading preview..."
              : `Currently: ${currentStageText}`}
        </p>
      </div>
    </div>
  );
}
