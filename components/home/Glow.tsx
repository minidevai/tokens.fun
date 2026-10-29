"use client";

import { useEffect, useRef, useState } from "react";

const GRADIENT = (x: number, y: number) =>
  `radial-gradient(340px circle at ${x}px ${y}px, rgba(150,188,255,0.36) 0%, rgba(45,107,224,0.15) 45%, transparent 75%)`;

// EarnKit's pointer light. Listens on its parent; moves by writing the layer's style (no React state per move).
// Renders nothing for reduced motion or devices without hover.
export default function Glow() {
  const [enabled, setEnabled] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const off = window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)");
    const update = () => setEnabled(!off.matches);
    update();
    off.addEventListener?.("change", update);
    return () => off.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    const layer = ref.current;
    const host = layer?.parentElement;
    if (!enabled || !layer || !host) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const paint = () => {
      frame = 0;
      layer.style.background = GRADIENT(x, y);
      layer.style.opacity = "1";
    };
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      x = Math.round(e.clientX - r.left);
      y = Math.round(e.clientY - r.top);
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const leave = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      layer.style.opacity = "0";
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        mixBlendMode: "screen",
        transition: "opacity 700ms ease-out",
        opacity: 0,
        background: GRADIENT(0, 0),
      }}
    />
  );
}
