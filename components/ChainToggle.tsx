"use client";

/**
 * ChainToggle — compact icon-only Base ⇄ Robinhood switch for the Navbar.
 * Logos only (no labels); sized to match the other nav pills. Flipping it both
 * sets the active view chain (ChainProvider, persisted + shareable via ?chain=)
 * AND switches the connected wallet's network to that chain, so trading/launching
 * is ready without a second prompt. Declining the wallet prompt still flips the view.
 */
import { useActiveChain } from "@/app/providers/ChainProvider";
import { useWallets } from "@privy-io/react-auth";
import { CHAINS, SUPPORTED_CHAIN_IDS, getChain } from "@/lib/chains/registry";

/* eslint-disable @typescript-eslint/no-explicit-any */

export default function ChainToggle() {
  const { chainId, setChainId } = useActiveChain();
  const { wallets } = useWallets();

  const switchWallet = async (id: number) => {
    const wallet = wallets[0];
    if (!wallet) return; // no wallet connected — the view still switches
    try {
      const provider = await wallet.getEthereumProvider();
      const current = parseInt((await provider.request({ method: "eth_chainId" })) as string, 16);
      if (current === id) return;
      const hex = `0x${id.toString(16)}`;
      try {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
      } catch (e: any) {
        if (e?.code === 4902) {
          const c = getChain(id);
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: hex,
                chainName: c.label,
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls: [c.rpcUrl],
                blockExplorerUrls: [c.explorerTokenUrl("").replace(/\/token\/$/, "")],
              },
            ],
          });
        }
      }
    } catch {
      /* user declined / provider error — view already switched, they can switch manually */
    }
  };

  const handleSelect = (id: number) => {
    setChainId(id);
    void switchWallet(id);
  };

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
            onClick={() => handleSelect(id)}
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
