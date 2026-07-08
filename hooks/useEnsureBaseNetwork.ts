"use client";

/**
 * Back-compat wrapper. The Base-only network hook is now a thin call into the
 * generalized `useEnsureNetwork`. Existing callers keep the same API and
 * behavior (ensures the wallet is on Base / 8453).
 *
 * New code should prefer `useEnsureNetwork(chainId)` with the active chain.
 */
import { useEnsureNetwork } from "./useEnsureNetwork";

const BASE_CHAIN_ID = 8453;

export function useEnsureBaseNetwork() {
  return useEnsureNetwork(BASE_CHAIN_ID);
}
