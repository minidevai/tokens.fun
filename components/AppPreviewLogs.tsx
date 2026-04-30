"use client";

import { useMemo } from "react";
import { FaCheckCircle } from "react-icons/fa";
import { FaCircleNotch, FaBolt } from "react-icons/fa6";

const VOLUME_THRESHOLD = parseFloat(
  process.env.NEXT_PUBLIC_VOLUME_THRESHOLD || "1",
);

const MESSAGES = {
  waiting: ["Waking up", "Getting ready", "Searching", "Powering up"],
  building: ["Building", "Putting it together", "Working on it", "Assembling"],
  deploying: ["Almost done", "Coming online", "Wrapping up", "Nearly there"],
  done: ["Ready.", "We're live.", "It's time.", "Done."],
};

interface AppPreviewLogsProps {
  volume24h: number;
  isCompleted?: boolean;
  hasPreview?: boolean;
  onGoLive?: () => void;
  isDeploying?: boolean;
}

export default function AppPreviewLogs({
  volume24h,
  isCompleted = false,
  hasPreview = false,
  onGoLive,
  isDeploying = false,
}: AppPreviewLogsProps) {
  const volumeMet = volume24h >= VOLUME_THRESHOLD;

  const statusMessage = useMemo(() => {
    let category: keyof typeof MESSAGES = "waiting";
    if (isCompleted) category = "done";
    else if (isDeploying || hasPreview) category = "deploying";
    else if (volumeMet) category = "building";

    const list = MESSAGES[category];
    return list[Math.floor(Math.random() * list.length)];
  }, [volumeMet, isCompleted, isDeploying, hasPreview]);

  const progressPercent = !volumeMet
    ? Math.min(10, (volume24h / VOLUME_THRESHOLD) * 100)
    : isCompleted
      ? 100
      : hasPreview
        ? 80
        : 40;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-center">
      <div className="mb-8">
        {!volumeMet ||
        isDeploying ||
        (volumeMet && !hasPreview && !isCompleted) ? (
          <div className="relative flex items-center justify-center">
            <div className="absolute w-16 h-16 bg-primary/10 rounded-full animate-ping" />
            <div className="relative w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center">
              <FaBolt className="w-8 h-8 text-primary animate-pulse" />
            </div>
          </div>
        ) : isCompleted ? (
          <FaCheckCircle className="w-12 h-12 text-green-500 animate-in zoom-in" />
        ) : (
          <FaCircleNotch className="w-12 h-12 text-primary animate-spin" />
        )}
      </div>

      <h2 className="text-4xl font-bold text-foreground mb-2 transition-all">
        {statusMessage}
      </h2>

      <p className="text-xl text-muted-foreground mb-8 max-w-[450px]">
        {!volumeMet
          ? `Need $${volume24h.toFixed(2)} / $${VOLUME_THRESHOLD.toFixed(2)} to start.`
          : isCompleted
            ? "Your app is live and ready."
            : "This may take a while."}
      </p>

      <div className="w-full max-w-lg">
        <div className="flex justify-between text-base uppercase tracking-widest text-muted-foreground mb-2 font-bold">
          <span>{volumeMet ? "Progress" : "Threshold"}</span>
          <span>{Math.round(progressPercent)}%</span>
        </div>
        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-1000"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
