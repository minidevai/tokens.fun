"use client";

/**
 * Back-compat shim — Base-specific wrapper over the generalized useEnsureNetwork.
 * Prefer useEnsureNetwork(chainId) directly for chain-aware flows.
 */
import { useEnsureNetwork } from "./useEnsureNetwork";

export function useEnsureBaseNetwork() {
  return useEnsureNetwork(8453);
}
