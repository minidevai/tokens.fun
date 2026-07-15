"use client";

import { useEffect, useState } from "react";

import { BUILDER_LAUNCH_ISO } from "@/lib/builder-launch";

// Builder genesis launch — the instant lives in lib/builder-launch.ts (shared
// with the server-side preview gate) so the countdown and the gate can never
// disagree about when the door opens.
export const BUILDER_LAUNCH = new Date(BUILDER_LAUNCH_ISO);

export type Remaining = { days: number; hours: number; minutes: number; seconds: number; done: boolean };

/** Live countdown to `target`. Returns null until mounted (avoids SSR/hydration mismatch). */
export function useCountdown(target: Date): Remaining | null {
  const [rem, setRem] = useState<Remaining | null>(null);
  useEffect(() => {
    const tick = () => {
      const ms = target.getTime() - Date.now();
      if (ms <= 0) return setRem({ days: 0, hours: 0, minutes: 0, seconds: 0, done: true });
      const s = Math.floor(ms / 1000);
      setRem({
        days: Math.floor(s / 86400),
        hours: Math.floor((s % 86400) / 3600),
        minutes: Math.floor((s % 3600) / 60),
        seconds: s % 60,
        done: false,
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target]);
  return rem;
}

/** The launch instant formatted in the VIEWER's own timezone (e.g. "Wed, Jul 15, 7:45 PM GMT+5:30").
 *  null until mounted so the server + client agree on first paint. */
export function useViewerLaunchTime(target: Date): string | null {
  const [str, setStr] = useState<string | null>(null);
  useEffect(() => {
    try {
      setStr(
        target.toLocaleString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }),
      );
    } catch {
      setStr(target.toUTCString());
    }
  }, [target]);
  return str;
}
