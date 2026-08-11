import { getChain, isSupportedChain, DEFAULT_CHAIN_ID } from "@/lib/chains/registry";
interface GeckoTerminalProps {
  poolAddress: string;
  chainId: number;
}

export default function GeckoTerminal({
  poolAddress,
  chainId,
}: GeckoTerminalProps) {
  // Map chain ID to GeckoTerminal network name
  // From the registry, not a local map. The map had no Arbitrum entry and fell
  // back to "base", so an Arbitrum pool rendered a BASE chart — the wrong chain's
  // data, which looks correct and is not.
  const network = isSupportedChain(chainId)
    ? getChain(chainId).geckoTerminalSlug
    : getChain(DEFAULT_CHAIN_ID).geckoTerminalSlug;

  // GeckoTerminal uses the pool address for the chart
  const geckoUrl = `https://www.geckoterminal.com/${network}/pools/${poolAddress}?embed=1&info=0&swaps=0&light_chart=1&chart_type=price&resolution=15m`;

  return (
    <div className="w-full h-full lg:h-[70vh] py-1.5 flex flex-col rounded-[2.25rem] border border-border bg-background overflow-hidden">
      {/* Inner Scrollable Container */}
      <div className="flex-1 p-4 space-y-4">
        {/* Iframe Section */}
        <div className="w-full overflow-hidden">
          <iframe
            id="geckoterminal-embed"
            title="GeckoTerminal Embed"
            src={geckoUrl}
            allow="clipboard-write"
            allowFullScreen
            /* We use a fixed height or min-height here so the content below it 
           is accessible via the parent's scrollbar */
            className="w-full h-[60vh] lg:h-[65vh] block"
          />
        </div>
      </div>
    </div>
  );
}
