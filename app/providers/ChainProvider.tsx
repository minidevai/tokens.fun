"use client";

/**
 * Global active-chain context. Holds which chain the user has toggled to
 * (Base or Arbitrum), persisted to localStorage. Everything chain-aware
 * (create flow, listings, trade, fees) reads `useActiveChain()`.
 *
 * Token *detail* pages must derive their chain from the token record, NOT this
 * toggle — a Base token deep-linked while the toggle is on Arbitrum must still
 * render as Base.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { getChainConfig, type ChainConfig } from "@/lib/chains/registry";
import {
  resolveActiveChainId,
  DEFAULT_CHAIN_ID,
  ACTIVE_CHAIN_STORAGE_KEY,
} from "@/lib/chains/activeChain";

interface ChainContextValue {
  chainId: number;
  chain: ChainConfig;
  setChainId: (id: number) => void;
}

const ChainContext = createContext<ChainContextValue | null>(null);

export function ChainProvider({ children }: { children: React.ReactNode }) {
  // Start at the default for a stable SSR/first-paint, then hydrate from storage.
  const [chainId, setChainIdState] = useState<number>(DEFAULT_CHAIN_ID);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(ACTIVE_CHAIN_STORAGE_KEY);
      const resolved = resolveActiveChainId(stored);
      if (resolved !== chainId) setChainIdState(resolved);
    } catch {
      // localStorage unavailable (SSR / privacy mode) — keep the default.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setChainId = useCallback((id: number) => {
    const resolved = resolveActiveChainId(id);
    setChainIdState(resolved);
    try {
      window.localStorage.setItem(ACTIVE_CHAIN_STORAGE_KEY, String(resolved));
    } catch {
      // ignore persistence failures
    }
  }, []);

  const chain = getChainConfig(chainId);

  return (
    <ChainContext.Provider value={{ chainId, chain, setChainId }}>
      {children}
    </ChainContext.Provider>
  );
}

export function useActiveChain(): ChainContextValue {
  const ctx = useContext(ChainContext);
  if (!ctx) {
    throw new Error("useActiveChain must be used within a <ChainProvider>");
  }
  return ctx;
}
