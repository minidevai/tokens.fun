"use client";

import { useState, useEffect } from "react";
import { FaCircleNotch, FaCheckCircle } from "react-icons/fa";

interface AppPreviewLogsProps {
  volume24h: number;
  onComplete?: () => void;
}

const STAGES = [
  { text: "Hit the volume target", icon: "📈" },
  { text: "Analyzing your requirements", icon: "🔍" },
  { text: "Setting up project structure", icon: "📁" },
  { text: "Installing dependencies", icon: "📦" },
  { text: "Writing core application files", icon: "💻" },
  { text: "Creating UI components", icon: "🎨" },
  { text: "Configuring build tools", icon: "⚙️" },
  { text: "Running tests and validation", icon: "🧪" },
  { text: "Finalizing deployment config", icon: "🚀" },
];

export default function AppPreviewLogs({
  volume24h,
  onComplete,
}: AppPreviewLogsProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const targetVolume = 1.0;
  const isVolumeMet = volume24h >= targetVolume;

  // Mock progression logic once volume is met
  useEffect(() => {
    if (!isVolumeMet) {
      setCurrentStep(0);
      return;
    }

    // Start from the second step (index 1) since index 0 is "Hit the volume target"
    if (currentStep === 0) setCurrentStep(1);

    const interval = setInterval(() => {
      setCurrentStep((prev) => {
        if (prev < STAGES.length - 1) return prev + 1;
        clearInterval(interval);
        if (onComplete) onComplete();
        return prev;
      });
    }, 3000);

    return () => clearInterval(interval);
  }, [isVolumeMet, onComplete, currentStep]);

  /**
   * CALCULATE PROGRESS BY STEPS
   * If volume is met, progress = (completed steps / total steps) * 100
   * Otherwise, it shows the progress toward the first dollar.
   */
  const progressPercent = isVolumeMet
    ? ((currentStep + 1) / STAGES.length) * 100
    : Math.min(5, (volume24h / targetVolume) * 100); // Small visual hint until $1 hit

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* 1. Steps Timeline Section */}
      <div className="flex-1 overflow-y-auto pt-0 p-8 scrollbar-hide">
        <div className="relative space-y-8">
          <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-border z-0" />

          <div className="space-y-8">
            {STAGES.map((stage, idx) => {
              const isFinished =
                idx < currentStep || (idx === 0 && isVolumeMet);
              const isActive = idx === currentStep;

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
                      {stage.text}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Progress Bar Section */}
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="font-semibold text-text text-sm">
            {isVolumeMet ? "Building App..." : "Idea"}
          </span>
          <span className="text-xs font-medium text-text-muted">
            {isVolumeMet
              ? `${currentStep + 1} / ${STAGES.length} Steps`
              : `$${volume24h.toFixed(2)} / $${targetVolume.toFixed(2)}`}
          </span>
        </div>

        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-200/50">
          <div
            className="h-full bg-green-500 rounded-full transition-all duration-700 ease-in-out relative animate-dots"
            style={{
              width: `${progressPercent}%`,
              backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.4) 20%, transparent 20%)`,
              backgroundSize: "15px 100%",
            }}
          />
        </div>

        <p className="text-xs text-text-muted mt-3">
          {isVolumeMet
            ? `Currently: ${STAGES[currentStep].text}`
            : "Hit the volume target and your app gets built."}
        </p>
      </div>
    </div>
  );
}
