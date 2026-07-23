"use client";

/**
 * ChainToggle — the Base ⇄ Robinhood switch on the home page.
 *
 * Flips the active chain in ChainProvider (persisted + shareable via ?chain=).
 * Minimal branding: each segment shows the chain's logo + label; the active
 * segment is filled. No accent repaint (per product decision). The logo falls
 * back to label-only if its asset is missing.
 */
import { useActiveChain } from "@/app/providers/ChainProvider";
import { CHAINS, SUPPORTED_CHAIN_IDS } from "@/lib/chains/registry";

export default function ChainToggle() {
  const { chainId, setChainId } = useActiveChain();

  return (
    <div
      role="tablist"
      aria-label="Select chain"
      className="inline-flex items-center gap-1 rounded-full border border-border bg-background p-1"
    >
      {SUPPORTED_CHAIN_IDS.map((id) => {
        const c = CHAINS[id];
        const active = id === chainId;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            onClick={() => setChainId(id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={c.logo}
              alt=""
              width={16}
              height={16}
              className="rounded-full object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
            {c.label}
          </button>
        );
      })}
    </div>
  );
}
