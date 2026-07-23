"use client";

/**
 * ChainToggle — compact icon-only Base ⇄ Robinhood switch for the Navbar.
 * Logos only (no labels); sized to match the other nav pills. The active chain's
 * logo is full-opacity on a subtle pill, the inactive one is dimmed. Flips the
 * active chain in ChainProvider (persisted + shareable via ?chain=).
 */
import { useActiveChain } from "@/app/providers/ChainProvider";
import { CHAINS, SUPPORTED_CHAIN_IDS } from "@/lib/chains/registry";

export default function ChainToggle() {
  const { chainId, setChainId } = useActiveChain();

  return (
    <div
      role="tablist"
      aria-label="Select chain"
      className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-border bg-background px-2 md:min-h-[44px]"
    >
      {SUPPORTED_CHAIN_IDS.map((id) => {
        const c = CHAINS[id];
        const active = id === chainId;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            aria-label={c.label}
            title={c.label}
            onClick={() => setChainId(id)}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
              active ? "bg-gray-100 opacity-100" : "opacity-40 hover:opacity-100"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={c.logo}
              alt={c.label}
              width={20}
              height={20}
              className="rounded-full object-contain"
            />
          </button>
        );
      })}
    </div>
  );
}
