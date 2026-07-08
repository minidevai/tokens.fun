"use client";

import React, { createContext, useContext, useState } from "react";
import dynamic from "next/dynamic";

const SwapModal = dynamic(
  () =>
    import("@/components/SwapModel").then((m) => ({ default: m.SwapModal })),
  { ssr: false },
);

const ClankerTokenModal = dynamic(
  () =>
    import("@/components/create/ClankerTokenModal").then((m) => ({
      default: m.ClankerTokenModal,
    })),
  { ssr: false },
);

export interface SwapTokenInfo {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
  poolAddress?: string;
  /** Chain the token trades on (8453 Base, 42161 Arbitrum). Defaults to Base. */
  chainId?: number;
  /** Uniswap v4 pool hook — needed to build the pool key on Arbitrum/Clanker. */
  hookAddress?: string;
}

type ModalContextType = {
  openSwap: (token?: SwapTokenInfo) => void;
  closeSwap: () => void;
  openClankerToken: () => void;
  closeClankerToken: () => void;
  swapToken: SwapTokenInfo | null;
};

const ModalContext = createContext<ModalContextType | null>(null);

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapToken, setSwapToken] = useState<SwapTokenInfo | null>(null);
  const [clankerTokenOpen, setClankerTokenOpen] = useState(false);

  const openSwap = (token?: SwapTokenInfo) => {
    setSwapToken(token || null);
    setSwapOpen(true);
  };

  const closeSwap = () => {
    setSwapOpen(false);
    setSwapToken(null);
  };

  return (
    <ModalContext.Provider
      value={{
        openSwap,
        closeSwap,
        openClankerToken: () => setClankerTokenOpen(true),
        closeClankerToken: () => setClankerTokenOpen(false),
        swapToken,
      }}
    >
      {children}

      <SwapModal open={swapOpen} onClose={closeSwap} targetToken={swapToken} />
      <ClankerTokenModal
        open={clankerTokenOpen}
        onClose={() => setClankerTokenOpen(false)}
      />
    </ModalContext.Provider>
  );
}

export function useModal() {
  const ctx = useContext(ModalContext);
  if (!ctx) {
    throw new Error("useModal must be used inside ModalProvider");
  }
  return ctx;
}
