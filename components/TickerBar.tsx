export default function TickerBar() {
  const stats = [
    { label: "total market cap", value: "$205.82M" },
    { label: "agent fees earned", value: "$159.2K" },
    { label: "tokens launched", value: "8251" },
    { label: "total volume", value: "$129.88M" },
  ];

  const displayStats = [...stats, ...stats, ...stats];

  return (
    <div className="w-full overflow-hidden bg-bg-secondary border-y border-border py-2">
      <div className="animate-ticker flex whitespace-nowrap">
        {displayStats.map((stat, index) => (
          <div key={index} className="flex items-center px-8 space-x-2">
            <span className="text-xs md:text-sm uppercase tracking-wider text-text-muted font-medium">
              {stat.label}:
            </span>
            <span className="text-sm md:text-base  font-bold text-primary">
              {stat.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
