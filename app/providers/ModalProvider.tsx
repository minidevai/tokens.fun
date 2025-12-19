"use client";

import React, { createContext, useContext, useState } from "react";
import { SwapModal } from "@/components/SwapModel";
import { ClankerTokenModal } from "@/components/ClankerTokenModal";

type ModalContextType = {
  openSwap: () => void;
  closeSwap: () => void;
  openClankerToken: () => void;
  closeClankerToken: () => void;
};

const ModalContext = createContext<ModalContextType | null>(null);

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [swapOpen, setSwapOpen] = useState(false);
  const [clankerTokenOpen, setClankerTokenOpen] = useState(false);

  return (
    <ModalContext.Provider
      value={{
        openSwap: () => setSwapOpen(true),
        closeSwap: () => setSwapOpen(false),
        openClankerToken: () => setClankerTokenOpen(true),
        closeClankerToken: () => setClankerTokenOpen(false),
      }}
    >
      {children}

      <SwapModal open={swapOpen} onClose={() => setSwapOpen(false)} />
      <ClankerTokenModal open={clankerTokenOpen} onClose={() => setClankerTokenOpen(false)} />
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
