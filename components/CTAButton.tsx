"use client";

import React from "react";
import { useModal, type SwapTokenInfo } from "@/app/providers/ModalProvider";

type CTAButtonProps = {
  children: React.ReactNode;
  className?: string;
  tokenInfo?: SwapTokenInfo;
};

export default function CTAButton({
  children,
  className = "",
  tokenInfo,
}: CTAButtonProps) {
  const { openSwap } = useModal();

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openSwap(tokenInfo);
      }}
      className={`inline-flex items-center justify-center px-8 py-3 md:py-3.5 rounded-full font-semibold font-title bg-primary text-white hover:bg-[#28a84d] ${className}`}
    >
      {children}
    </button>
  );
}
