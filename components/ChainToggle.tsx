"use client";

/**
 * Global Base / Arbitrum toggle. Drives the active-chain context that the rest
 * of the app reads. Renders one pill per supported chain from the registry.
 */
import { useActiveChain } from "@/app/providers/ChainProvider";
import { SUPPORTED_CHAIN_IDS, getChainConfig } from "@/lib/chains/registry";

export function ChainToggle({ className = "" }: { className?: string }) {
  const { chainId, setChainId } = useActiveChain();

  return (
    <div
      role="tablist"
      aria-label="Active network"
      className={`inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] p-0.5 ${className}`}
    >
      {SUPPORTED_CHAIN_IDS.map((id) => {
        const c = getChainConfig(id);
        const active = id === chainId;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => setChainId(id)}
            className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
              active
                ? "bg-[var(--foreground)] text-[var(--background)]"
                : "text-[var(--foreground)] opacity-60 hover:opacity-100"
            }`}
          >
            {c.displayName}
          </button>
        );
      })}
    </div>
  );
}
