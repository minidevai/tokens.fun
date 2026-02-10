"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Leaderboard } from "@/types/leaderboard";
import { TokenSortOption } from "@/app/lib/api";
import { IoChevronBack, IoChevronForward } from "react-icons/io5";
import { FiLoader } from "react-icons/fi";

const TABS: { id: TokenSortOption; label: string }[] = [
  { id: "tx-h24-agents", label: "Top agents 24h" },
  { id: "tx-h24", label: "Top apps 24h" },
  { id: "market-cap", label: "Market Cap" },
  { id: "deployed-at", label: "Newest Tokens" },
];

const ITEMS_PER_PAGE = 7;

export default function LeaderboardClient({
  initialData,
}: {
  initialData: Record<string, Leaderboard[]>;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TokenSortOption>("tx-h24-agents");
  const [currentPage, setCurrentPage] = useState(1);
  const [loadingTokenId, setLoadingTokenId] = useState<string | null>(null);

  const allTokens = initialData[activeTab] || [];
  const totalPages = Math.ceil(allTokens.length / ITEMS_PER_PAGE);

  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedTokens = allTokens.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  const formatPercent = (val: number) => (
    <span className={val >= 0 ? "text-primary" : "text-negative"}>
      {val >= 0 ? "+" : ""}
      {val.toFixed(1)}%
    </span>
  );

  const formatMoney = (n: number) => {
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
    return `$${n.toFixed(0)}`;
  };

  const handleTabChange = (id: TokenSortOption) => {
    setActiveTab(id);
    setCurrentPage(1);
  };

  const handleTokenClick = (tokenId: string) => {
    setLoadingTokenId(tokenId);
    router.push(`/coin/${tokenId}`);
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    for (let i = 1; i <= totalPages; i++) {
      if (
        i === 1 ||
        i === totalPages ||
        (i >= currentPage - 1 && i <= currentPage + 1)
      ) {
        pages.push(i);
      } else if (i === currentPage - 2 || i === currentPage + 2) {
        pages.push("...");
      }
    }
    return [...new Set(pages)];
  };

  // Helper to get gradient class based on handle
  const getGradientClass = (handle: string) => {
    const firstChar = handle.charAt(0).toUpperCase();
    return firstChar.charCodeAt(0) % 2 === 0
      ? "bg-gradient-to-br from-green-400 to-green-600"
      : "bg-gradient-to-br from-orange-400 to-orange-600";
  };

  return (
    <div className="w-full max-w-full overflow-hidden">
      {/* Tabs */}
      <div className="overflow-x-auto scrollbar-hide mb-6 border-b border-border">
        <div className="flex flex-nowrap gap-6 min-w-max pb-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`pb-4 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? "border-b-2 border-primary text-text"
                  : "text-text-muted hover:text-text"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto scrollbar-hide rounded-xl">
        <div className="min-w-[900px]">
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="text-xs uppercase border-b border-border text-text-subtle">
                <th className="py-4 w-[6%] text-center">#</th>
                <th className="py-4 w-[24%]">Token</th>
                <th className="py-4 w-[18%]">Creator</th>
                <th className="py-4 w-[10%] text-right">1h</th>
                <th className="py-4 w-[10%] text-right">6h</th>
                <th className="py-4 w-[10%] text-right">24h</th>
                <th className="py-4 w-[11%] text-right">Volume</th>
                <th className="py-4 w-[11%] text-right">MCap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginatedTokens.map((token, index) => {
                const position = startIndex + index + 1;
                const creatorFirstLetter = token.creator.handle
                  .charAt(0)
                  .toUpperCase();
                const creatorGradient = getGradientClass(token.creator.handle);

                return (
                  <tr
                    key={token.id}
                    onClick={() => handleTokenClick(token.id)}
                    className="hover:bg-bg-secondary/30 transition-colors group cursor-pointer"
                  >
                    <td className="py-4 text-center">
                      <div className="flex justify-center items-center">
                        {loadingTokenId === token.id && (
                          <div className="absolute inset-0 bg-white/50 flex items-center justify-center z-10">
                            <FiLoader className="w-5 h-5 animate-spin text-primary" />
                          </div>
                        )}
                        {position === 1 ? (
                          <img
                            src="/images/gold.png"
                            alt="1"
                            className="w-6 h-6 object-contain"
                          />
                        ) : position === 2 ? (
                          <img
                            src="/images/silver.png"
                            alt="2"
                            className="w-6 h-6 object-contain"
                          />
                        ) : position === 3 ? (
                          <img
                            src="/images/bronze.png"
                            alt="3"
                            className="w-6 h-6 object-contain"
                          />
                        ) : (
                          <span className="font-mono text-sm text-text-muted">
                            {position}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 truncate">
                      <div className="flex items-center gap-3">
                        {token.image ? (
                          <img
                            src={token.image}
                            className="w-10 h-10 rounded-full bg-bg shrink-0 object-cover border border-border/50"
                            alt=""
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-bg-secondary shrink-0 flex items-center justify-center text-[10px]">
                            {token.symbol.slice(0, 2)}
                          </div>
                        )}
                        <div className="truncate">
                          <div className="font-bold text-sm truncate">
                            {token.name}
                          </div>
                          <div className="text-xs text-text-subtle uppercase truncate">
                            {token.symbol}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 truncate text-sm">
                      <div className="flex items-center gap-2 truncate">
                        {token.creator.avatar ? (
                          <img
                            src={token.creator.avatar}
                            className="w-5 h-5 rounded-full shrink-0 object-cover"
                            alt=""
                          />
                        ) : (
                          <div
                            className={`w-5 h-5 rounded-full ${creatorGradient} shrink-0 flex items-center justify-center text-white text-[10px] font-semibold`}
                          >
                            {creatorFirstLetter}
                          </div>
                        )}
                        <span className="truncate text-text-muted group-hover:text-text transition-colors">
                          @{token.creator.handle}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 text-right font-mono text-sm">
                      {formatPercent(token.priceChange.h1)}
                    </td>
                    <td className="py-4 text-right font-mono text-sm">
                      {formatPercent(token.priceChange.h6)}
                    </td>
                    <td className="py-4 text-right font-mono text-sm">
                      {formatPercent(token.priceChange.h24)}
                    </td>
                    <td className="py-4 text-right font-mono text-sm text-text-muted">
                      {formatMoney(token.volume)}
                    </td>
                    <td className="py-4 text-right font-mono text-sm font-semibold">
                      {formatMoney(token.marketCap)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="p-2 rounded-lg hover:bg-bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <IoChevronBack className="w-4 h-4" />
          </button>

          {getPageNumbers().map((page, i) =>
            page === "..." ? (
              <span key={`ellipsis-${i}`} className="px-2 text-text-muted">
                ...
              </span>
            ) : (
              <button
                key={page}
                onClick={() => setCurrentPage(page as number)}
                className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                  currentPage === page
                    ? "bg-primary text-white"
                    : "hover:bg-bg-secondary text-text-muted"
                }`}
              >
                {page}
              </button>
            )
          )}

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="p-2 rounded-lg hover:bg-bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <IoChevronForward className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
