interface GeckoTerminalProps {
  poolAddress: string;
  chainId: number;
}

export default function GeckoTerminal({ poolAddress, chainId }: GeckoTerminalProps) {
  // Map chain ID to GeckoTerminal network name
  const networkMap: Record<number, string> = {
    8453: "base",
    10143: "monad", // Monad testnet - may need adjustment
  };
  
  const network = networkMap[chainId] ?? "base";
  
  // GeckoTerminal uses the pool address for the chart
  const geckoUrl = `https://www.geckoterminal.com/${network}/pools/${poolAddress}?embed=1&info=0&swaps=0&light_chart=1&chart_type=price&resolution=15m`;

  return (
    <div className="w-full h-full lg:w-full lg:h-full p-4 rounded-[2.25rem] border overflow-hidden">
      <iframe
        id="geckoterminal-embed"
        title="GeckoTerminal Embed"
        src={geckoUrl}
        allow="clipboard-write"
        allowFullScreen
        className="w-full h-[65vh] lg:h-full px-5 py-5 rounded-2xl"
      />
    </div>
  );
}
