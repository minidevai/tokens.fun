"use client";

/**
 * ChainProvider — holds the active chain for the home toggle (Base ⇄ Robinhood).
 *
 * Init order on the client: `?chain=` URL param → localStorage("tf.activeChain") → Base.
 * Server render is Base-safe (no window), and we reconcile to the persisted/URL value in
 * an effect, so there's no hydration mismatch (at most a one-frame toggle reconcile).
 *
 * The active chain governs ONLY the home list filter and the launch target. Coin/admin
 * pages always read a token's own `chainId` from its DB row, never this context.
 */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import {
  getChain,
  isSupportedChain,
  DEFAULT_CHAIN_ID,
  type ChainConfig,
} from "@/lib/chains/registry";
import { chainKeyToId } from "@/lib/chains/activeChain";

const STORAGE_KEY = "tf.activeChain";

interface ChainContextValue {
  chainId: number;
  chain: ChainConfig;
  setChainId: (id: number) => void;
  /** False until the persisted chain is read on mount — lets chain-dependent UI
   *  show a brief loading state instead of flashing the default (Base) first. */
  hydrated: boolean;
}

const ChainContext = createContext<ChainContextValue | null>(null);

function readInitialChainId(): number {
  if (typeof window === "undefined") return DEFAULT_CHAIN_ID;
  // URL param first (so a shared ?chain=robinhood link wins), then localStorage.
  const param = new URLSearchParams(window.location.search).get("chain");
  if (param) {
    const fromKey = chainKeyToId(param);
    if (isSupportedChain(fromKey)) return fromKey;
    const asNum = parseInt(param, 10);
    if (isSupportedChain(asNum)) return asNum;
  }
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored) {
    const n = parseInt(stored, 10);
    if (isSupportedChain(n)) return n;
  }
  return DEFAULT_CHAIN_ID;
}

export function ChainProvider({ children }: { children: ReactNode }) {
  // SSR-safe initial value; reconcile to persisted/URL value after mount.
  const [chainId, setChainIdState] = useState<number>(DEFAULT_CHAIN_ID);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const desired = readInitialChainId();
    if (desired !== chainId) setChainIdState(desired);
    setHydrated(true);
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setChainId = useCallback((id: number) => {
    if (!isSupportedChain(id)) return;
    setChainIdState(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, String(id));
      // Reflect in the URL for shareability, without a navigation.
      const url = new URL(window.location.href);
      url.searchParams.set("chain", getChain(id).key);
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  return (
    <ChainContext.Provider value={{ chainId, chain: getChain(chainId), setChainId, hydrated }}>
      {children}
    </ChainContext.Provider>
  );
}

export function useActiveChain(): ChainContextValue {
  const ctx = useContext(ChainContext);
  if (!ctx) throw new Error("useActiveChain must be used within <ChainProvider>");
  return ctx;
}
