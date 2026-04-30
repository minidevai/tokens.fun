"use client";

import { useState } from "react";
import { Holder } from "@/types/holders";
import { IoChevronBack, IoChevronForward } from "react-icons/io5";

const ITEMS_PER_PAGE = 5;

interface HoldersRowProps {
  holder: Holder;
  rank: number;
}

function Avatar({ name }: { name: string }) {
  return (
    <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-sm font-medium">
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function HoldersRow({ holder, rank }: HoldersRowProps) {
  return (
    <li className="flex items-center justify-between rounded-xl bg-background px-4 py-3">
      {/* Rank */}
      <>
        <span className="w-6 font-medium">{rank}</span>

        {/* Holder Info*/}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Avatar name={holder.name} />
          <div className="block text-sm font-medium truncate">
            {holder.name}
          </div>
        </div>
      </>
      {/* Percentage */}
      <span className="rounded-md bg-background px-3 py-1 text-sm font-semibold">
        {holder.percentage}%
      </span>
    </li>
  );
}

interface HoldersListProps {
  holders: Holder[];
}

export default function HoldersList({ holders }: HoldersListProps) {
  const [currentPage, setCurrentPage] = useState(1);

  const sortedHolders = [...holders].sort(
    (a, b) => b.percentage - a.percentage,
  );

  const totalPages = Math.ceil(sortedHolders.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedHolders = sortedHolders.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE,
  );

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

  return (
    <div className="w-full">
      <ol className="space-y-1">
        {paginatedHolders.map((holder, index) => (
          <HoldersRow
            key={holder.id}
            holder={holder}
            rank={startIndex + index + 1}
          />
        ))}
      </ol>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="p-2 rounded-lg hover:bg-secondary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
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
                className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                  currentPage === page
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-secondary text-muted-foreground"
                }`}
              >
                {page}
              </button>
            ),
          )}

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="p-2 rounded-lg hover:bg-secondary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <IoChevronForward className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
