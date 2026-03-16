interface GeckoTerminalProps {
  poolAddress: string;
  chainId: number;
}

export default function GeckoTerminal({
  poolAddress,
  chainId,
}: GeckoTerminalProps) {
  // Map chain ID to GeckoTerminal network name
  const networkMap: Record<number, string> = {
    8453: "base",
    10143: "monad", // Monad testnet - may need adjustment
  };

  const network = networkMap[chainId] ?? "base";

  // GeckoTerminal uses the pool address for the chart
  const geckoUrl = `https://www.geckoterminal.com/${network}/pools/${poolAddress}?embed=1&info=0&swaps=0&light_chart=1&chart_type=price&resolution=15m`;

  return (
    <div className="w-full h-full lg:h-[70vh] py-1.5 flex flex-col rounded-[2.25rem] border border-border bg-bg overflow-hidden">
      {/* Inner Scrollable Container */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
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

        {/* Announcements Section */}
        <div className="bg-bg rounded-[2rem] border border-border/60 p-6">
          <div className="flex items-center gap-2 mb-4">
            <h3 className="text-sm font-bold text-text uppercase tracking-widest">
              Announcements
            </h3>
          </div>

          <div className="min-h-[310px] flex flex-col items-center justify-center">
            <p className="text-xs text-text-muted font-medium">
              Twitter feed placeholder
            </p>
            <span className="text-[10px] text-text-muted/50 mt-1">
              Stay tuned for updates
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
