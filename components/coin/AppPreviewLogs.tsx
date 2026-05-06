"use client";

import { useEffect, useState } from "react";
import { FaCheckCircle } from "react-icons/fa";
import { FaBolt } from "react-icons/fa6";

const MESSAGES = {
  building: ["Building", "Putting it together", "Working on it", "Assembling"],
  deploying: ["Almost done", "Coming online", "Wrapping up", "Nearly there"],
  done: ["Ready.", "We're live.", "It's time.", "Done."],
};

interface AppPreviewLogsProps {
  isCompleted?: boolean;
  hasPreview?: boolean;
  isDeploying?: boolean;
}

export default function AppPreviewLogs({
  isCompleted = false,
  hasPreview = false,
  isDeploying = false,
}: AppPreviewLogsProps) {
  const category: keyof typeof MESSAGES = isCompleted
    ? "done"
    : isDeploying || hasPreview
      ? "deploying"
      : "building";

  // Pick a fresh message on the client whenever the category changes.
  // Math.random during render is impure (react-hooks/purity) and would
  // hydration-mismatch on SSR; doing the random pick in an effect keeps
  // the initial render deterministic and re-rolls only on state transitions.
  const [statusMessage, setStatusMessage] = useState(MESSAGES[category][0]);
  useEffect(() => {
    const list = MESSAGES[category];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional client-only random pick
    setStatusMessage(list[Math.floor(Math.random() * list.length)]);
  }, [category]);

  const progressPercent = isCompleted
    ? 100
    : isDeploying || hasPreview
      ? 80
      : 40;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-center">
      <div className="mb-8">
        {isCompleted ? (
          <FaCheckCircle className="w-12 h-12 text-green-500 animate-in zoom-in" />
        ) : (
          <div className="relative flex items-center justify-center">
            <div className="absolute w-16 h-16 bg-primary/10 rounded-full animate-ping" />
            <div className="relative w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center">
              <FaBolt className="w-8 h-8 text-primary animate-pulse" />
            </div>
          </div>
        )}
      </div>

      <h2 className="text-4xl font-bold text-foreground mb-2 transition-all">
        {statusMessage}
      </h2>

      <p className="text-xl text-muted-foreground mb-8 max-w-[450px]">
        {isCompleted ? "Your app is live and ready." : "This may take a while."}
      </p>

      <div className="w-full max-w-lg">
        <div className="flex justify-between text-base uppercase tracking-widest text-muted-foreground mb-2 font-bold">
          <span>Progress</span>
          <span>{progressPercent}%</span>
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
