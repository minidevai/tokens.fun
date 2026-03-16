"use client";
import { useState } from "react";
import { IoClose } from "react-icons/io5";

export default function WarningMsg() {
  const [isVisible, setIsVisible] = useState(true);

  if (!isVisible) return null;

  return (
    <div
      className="
        relative text-center py-2 text-xs md:text-sm font-medium
        bg-gradient-to-r
        from-[#1A1208] via-[#3A2608] to-[#1A1208]
        text-[#FFD84D]
        border-b border-[#5A3A0A] px-8
        tracking-wide
      "
    >
      <span>
        There is no tokens.fun token.{" "}
        <a
          href="https://clanker.world/clanker/0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07"
          className="underline font-semibold underline-offset-4"
          target="_blank"
          rel="noopener noreferrer"
        >
          MINI
        </a>{" "}
        is the only official token. Any token claiming to be the official
        tokens.fun token is a scam.
      </span>

      <button
        onClick={() => setIsVisible(false)}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-lg hover:opacity-70 transition-opacity"
        aria-label="Close warning"
      >
        <IoClose />
      </button>
    </div>
  );
}
