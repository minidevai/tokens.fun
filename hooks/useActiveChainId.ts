"use client";

/** Convenience selector for the active chain id set by the home toggle. */
import { useActiveChain } from "@/app/providers/ChainProvider";

export function useActiveChainId(): number {
  return useActiveChain().chainId;
}
