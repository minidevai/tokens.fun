"use client";

import { SwapModal } from "@/components/SwapModel";
import type { SwapTokenInfo } from "@/types/trade";

interface TradeModalClientProps {
  open: boolean;
  onClose: () => void;
  tokenInfo?: SwapTokenInfo;
  providerMode?: "context" | "isolated";
}

export default function TradeModalClient({
  open,
  onClose,
  tokenInfo,
  providerMode = "isolated",
}: TradeModalClientProps) {
  return (
    <SwapModal open={open} onClose={onClose} targetToken={tokenInfo ?? null} />
  );
}
