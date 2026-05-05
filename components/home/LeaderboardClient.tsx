"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Leaderboard } from "@/types/leaderboard";
import { TokenSortOption } from "@/app/lib/api";
import { IoChevronBack, IoChevronForward } from "react-icons/io5";
import { FiLoader } from "react-icons/fi";

const TABS: { id: TokenSortOption; label: string }[] = [
  { id: "tx-h24", label: "Tokens by Volume 24h" },
  { id: "market-cap", label: "Market Cap" },
  { id: "deployed-at", label: "Tokens by Revenue" },
];

const ITEMS_PER_PAGE = 10;

// Custom Dropdown Component
function CustomSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (val: TokenSortOption) => void;
  options: { id: TokenSortOption; label: string }[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.id === value);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center w-full gap-2 px-4 py-2 md:px-5 md:py-3 rounded-full text-xs md:text-sm font-medium transition-all border outline-none cursor-pointer
    ${
      isOpen
        ? "border-primary bg-background shadow-sm"
        : "border-border bg-background text-foreground hover:border-border-hover"
    }
  `}
      >
        <span className="truncate whitespace-nowrap leading-none text-left flex-1 min-w-0">
          {selectedOption?.label}
        </span>

        <svg
          className={`w-4 h-4 flex-shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 w-48 mt-2 bg-background border border-border rounded-2xl overflow-hidden animate-in fade-in zoom-in duration-150">
          <div>
            {options.map((opt) => (
              <button
                key={opt.id}
                onClick={() => {
                  onChange(opt.id);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-4 py-3 text-sm transition-colors cursor-pointer
                  ${
                    value === opt.id
                      ? "bg-primary text-white"
                      : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                  }
                `}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LeaderboardClient({
  tokensByVolume,
  tokensByMarketCap,
  tokensByRevenue,
}: {
  tokensByVolume: Leaderboard[];
  tokensByMarketCap: Leaderboard[];
  tokensByRevenue: Leaderboard[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TokenSortOption>("tx-h24");
  const [currentPage, setCurrentPage] = useState(1);
  const [loadingTokenId, setLoadingTokenId] = useState<string | null>(null);

  const allTokens =
    activeTab === "market-cap"
      ? tokensByMarketCap
      : activeTab === "deployed-at"
        ? tokensByRevenue
        : tokensByVolume;
  const totalPages = Math.ceil(allTokens.length / ITEMS_PER_PAGE);

  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedTokens = allTokens.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE,
  );

  const formatPercent = (val: number) => (
    <span className={val >= 0 ? "text-primary" : "text-destructive"}>
      {val >= 0 ? "+" : ""}
      {val.toFixed(1)}%
    </span>
  );

  const formatRevenue = (n: number) => {
    let formattedValue: string;

    if (n >= 1e6) {
      formattedValue = `$${(n / 1e6).toFixed(1)}m`;
    } else if (n >= 1e3) {
      formattedValue = `$${(n / 1e3).toFixed(1)}k`;
    } else {
      formattedValue = `$${n.toFixed(0)}`;
    }

    return (
      <span className="bg-gradient-to-br from-green-400 via-green-500 to-green-700 bg-clip-text text-transparent font-bold">
        {formattedValue}
      </span>
    );
  };

  const formatMoney = (n: number) => {
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
    return `$${n.toFixed(0)}`;
  };

  const handleTabChange = (id: TokenSortOption) => {
    setActiveTab(id);
    setCurrentPage(1);
  };

  // Route logic: rows backed by tokenApps get an app id (≠ tokenAddress) and
  // should open the app-focused page. Legacy synthetic rows (tokens with no
  // tokenApps row attached) keep id == tokenAddress and open the coin page.
  // See lib/server/leaderboard-read-model.ts:165 / 176 for where this gets
  // populated. Loading-spinner key remains the row id either way so the
  // exact row (not the whole token) flashes the spinner.
  const rowHref = (row: Leaderboard): string => {
    const isApp =
      row.id.toLowerCase() !== row.token.address.toLowerCase();
    return isApp ? `/app/${row.id}` : `/coin/${row.token.address}`;
  };

  const handleTokenClick = (row: Leaderboard) => {
    setLoadingTokenId(row.id);
    router.push(rowHref(row));
  };

  const handleTokenHover = (row: Leaderboard) => {
    router.prefetch(rowHref(row));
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

  const getGradientClass = (handle: string) => {
    const firstChar = handle.charAt(0).toUpperCase();
    return firstChar.charCodeAt(0) % 2 === 0
      ? "bg-gradient-to-br from-green-400 to-green-600"
      : "bg-gradient-to-br from-orange-400 to-orange-600";
  };

  return (
    // <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-background shadow-sm overflow-hidden">
    //   <div className="p-4 sm:p-8">
    <div className="w-full max-w-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-8 w-full">
        <h1 className="text-lg min-[420px]:text-xl md:text-2xl font-bold text-foreground min-w-0 flex-1">
          Leaderboard
        </h1>
        <div className="flex-shrink-0 w-[120px] min-[370px]:w-[170px] min-[420px]:w-[200px] md:w-auto transition-all">
          <CustomSelect
            value={activeTab}
            onChange={handleTabChange}
            options={TABS}
          />
        </div>
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto scrollbar-hide rounded-xl">
        <div className="min-w-[900px]">
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="text-xs uppercase border-b border-border text-subtle-foreground font-semibold tracking-wider">
                <th className="py-4 w-[6%] text-center">#</th>
                <th className="py-4 w-[24%]">Startup</th>
                <th className="py-4 w-[18%]">Builder</th>
                <th className="py-4 w-[12%] text-right">Revenue</th>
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

                let displayAvatar = token.creator.avatar;
                if (displayAvatar?.includes("twimg.com")) {
                  displayAvatar = displayAvatar.replace(
                    "_normal.",
                    "_400x400.",
                  );
                }

                return (
                  <tr
                    key={token.id}
                    onClick={() => handleTokenClick(token)}
                    onMouseEnter={() => handleTokenHover(token)}
                    className={`transition-all duration-150 group cursor-pointer relative select-none ${
                      loadingTokenId === token.id
                        ? ""
                        : "hover:bg-background/20 active:bg-background/70"
                    }`}
                  >
                    <td className="py-4 text-center">
                      <div className="flex justify-center items-center relative">
                        {loadingTokenId === token.id ? (
                          <FiLoader className="w-4 h-4 animate-spin text-primary" />
                        ) : position === 1 ? (
                          <Image
                            src="/images/gold.png"
                            alt="1st place"
                            width={24}
                            height={24}
                          />
                        ) : position === 2 ? (
                          <Image
                            src="/images/silver.png"
                            alt="2nd place"
                            width={24}
                            height={24}
                          />
                        ) : position === 3 ? (
                          <Image
                            src="/images/bronze.png"
                            alt="3rd place"
                            width={24}
                            height={24}
                          />
                        ) : (
                          <span className="font-mono text-sm text-muted-foreground">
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
                            className="w-10 h-10 rounded-full bg-background shrink-0 object-cover border border-border/50"
                            alt=""
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-background/40 shrink-0 flex items-center justify-center text-[10px]">
                            {token.symbol.slice(0, 2)}
                          </div>
                        )}
                        <div className="truncate">
                          <div
                            className={`font-bold text-sm truncate transition-colors ${loadingTokenId === token.id ? "text-primary" : ""}`}
                          >
                            {token.name}
                          </div>
                          {/* Linked-token pill: shows which coin this app is
                              attached to. When the app name matches the token
                              name (legacy synthetic rows), just show the
                              ticker; when they differ (multi-app tokens),
                              show the full "on TICKER" label so it's clear
                              which coin the app is anchored to. */}
                          <div className="text-xs text-subtle-foreground uppercase truncate flex items-center gap-1">
                            {token.name === token.token.name ? (
                              <span>{token.symbol}</span>
                            ) : (
                              <>
                                <span className="opacity-60 lowercase tracking-normal">
                                  on
                                </span>
                                {token.token.image ? (
                                  <img
                                    src={token.token.image}
                                    className="w-3 h-3 rounded-full object-cover"
                                    alt=""
                                  />
                                ) : null}
                                <span>{token.token.symbol}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 truncate text-sm">
                      {/* Builder link → /profile/[walletAddress]. stopPropagation
                          keeps the row's token-navigation click from firing when
                          a user clicks the builder. Falls back to a plain span
                          when the creator row has no wallet (legacy rows). */}
                      {token.creator.address ? (
                        <a
                          href={`/profile/${token.creator.address}`}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-2 truncate hover:text-primary transition-colors"
                        >
                          {token.creator.avatar || displayAvatar ? (
                            <img
                              src={displayAvatar}
                              className="w-5 h-5 rounded-full shrink-0 object-cover"
                              referrerPolicy="no-referrer"
                              alt=""
                            />
                          ) : (
                            <div
                              className={`w-5 h-5 rounded-full ${creatorGradient} shrink-0 flex items-center justify-center text-white text-[10px] font-semibold`}
                            >
                              {creatorFirstLetter}
                            </div>
                          )}
                          <span className="truncate text-muted-foreground group-hover:text-foreground transition-colors">
                            @{token.creator.handle}
                          </span>
                        </a>
                      ) : (
                        <div className="flex items-center gap-2 truncate">
                          {token.creator.avatar || displayAvatar ? (
                            <img
                              src={displayAvatar}
                              className="w-5 h-5 rounded-full shrink-0 object-cover"
                              referrerPolicy="no-referrer"
                              alt=""
                            />
                          ) : (
                            <div
                              className={`w-5 h-5 rounded-full ${creatorGradient} shrink-0 flex items-center justify-center text-white text-[10px] font-semibold`}
                            >
                              {creatorFirstLetter}
                            </div>
                          )}
                          <span className="truncate text-muted-foreground group-hover:text-foreground transition-colors">
                            @{token.creator.handle}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-4 text-right text-sm font-semibold text-foreground">
                      {formatRevenue(token.revenue)}
                    </td>
                    <td className="py-4 text-right text-sm">
                      {formatPercent(token.priceChange.h24)}
                    </td>
                    <td className="py-4 text-right text-sm text-muted-foreground">
                      {formatMoney(token.volume)}
                    </td>
                    <td className="py-4 text-right text-sm font-semibold">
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
        <div className="flex items-center justify-center gap-2 mt-8">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="p-2 rounded-lg hover:bg-background/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <IoChevronBack className="w-4 h-4" />
          </button>

          {getPageNumbers().map((page, i) =>
            page === "..." ? (
              <span
                key={`ellipsis-${i}`}
                className="px-2 text-muted-foreground"
              >
                ...
              </span>
            ) : (
              <button
                key={page}
                onClick={() => setCurrentPage(page as number)}
                className={`w-8 h-8 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                  currentPage === page
                    ? "bg-primary text-white shadow-md shadow-primary/20"
                    : "hover:bg-background/40 text-muted-foreground"
                }`}
              >
                {page}
              </button>
            ),
          )}

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="p-2 rounded-lg hover:bg-background/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <IoChevronForward className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
    //   </div>
    // </div>
  );
}
