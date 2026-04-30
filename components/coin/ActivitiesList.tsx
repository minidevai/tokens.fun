"use client";

import { useState } from "react";
import ActivityStatusButton from "./ActivityStatusButton";
import { Activity } from "@/types/activity";
import { IoChevronBack, IoChevronForward } from "react-icons/io5";

const ITEMS_PER_PAGE = 5;

function ActivityRow({ item }: { item: Activity }) {
  return (
    <div>
      <div
        className="grid py-3 items-center"
        style={{
          gridTemplateColumns: "minmax(90px, 0.8fr) auto 80px 90px 50px",
        }}
      >
        {/* Username */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="block text-sm font-medium text-foreground truncate">
            {item.user}
          </div>
        </div>

        {/* Status */}
        <div className="flex justify-end items-center">
          <ActivityStatusButton status={item.status} />
        </div>

        {/* Amount */}
        <div className="text-right text-sm font-semibold text-foreground">
          {item.amountShort}
        </div>

        {/* Price */}
        <div className="text-right text-sm text-subtle-foreground">
          {item.price}
        </div>

        {/* Time */}
        <div className="text-right text-xs text-muted-foreground">
          {item.timeAgo}
        </div>
      </div>
    </div>
  );
}

export default function ActivitiesList({ items }: { items: Activity[] }) {
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.ceil(items.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedItems = items.slice(startIndex, startIndex + ITEMS_PER_PAGE);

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
      <div
        className="
          mt-2 space-y-1
          max-h-[60vh] overflow-y-auto
          sm:max-h-none sm:overflow-visible
        "
      >
        {paginatedItems.map((activity) => (
          <ActivityRow key={activity.id} item={activity} />
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="p-2 rounded-lg hover:bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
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
            className="p-2 rounded-lg hover:bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <IoChevronForward className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
