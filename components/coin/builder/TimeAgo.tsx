"use client";

import { useEffect, useState } from "react";

function format(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/**
 * Relative timestamp that only renders after mount, so the server and first
 * client render agree (empty) — no `Date.now()` hydration mismatch. Optional
 * `prefix` is rendered together with the time (so nothing shows before mount).
 */
export default function TimeAgo({
  iso,
  prefix = "",
}: {
  iso: string;
  prefix?: string;
}) {
  const [text, setText] = useState("");

  useEffect(() => {
    let active = true;
    const update = () => {
      if (active) setText(format(iso));
    };
    // Defer the first update out of the effect body (avoids a synchronous
    // setState in the effect) and refresh the relative time every minute.
    const first = setTimeout(update, 0);
    const id = setInterval(update, 60_000);
    return () => {
      active = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [iso]);

  if (!text) return null;
  return (
    <>
      {prefix}
      {text}
    </>
  );
}
