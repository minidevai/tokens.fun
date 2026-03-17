"use client";

import React, { useState, useRef, useEffect } from "react";
import { Search, Loader2, X, ArrowLeft } from "lucide-react";
import { useClickAway } from "react-use";
import { useDebounce } from "use-debounce";
import SearchResultRow from "./SearchResultRow";

export default function SearchBar() {
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebounce(query, 300);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useClickAway(containerRef, () => setIsOpen(false));

  // Lock scroll on mobile when search is open
  useEffect(() => {
    if (isOpen && window.innerWidth < 768) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
  }, [isOpen]);

  useEffect(() => {
    const performSearch = async () => {
      if (debouncedQuery.length < 2) {
        setResults([]);
        return;
      }

      setLoading(true);
      try {
        setIsOpen(true);
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(debouncedQuery)}`,
        );
        const json = await response.json();
        setResults(json.data || []);
      } catch (err) {
        console.error("Search failed", err);
        setResults([]);
      } finally {
        setLoading(false);
      }
    };

    performSearch();
  }, [debouncedQuery]);

  return (
    <div className="mx-3.5">
      {/* Main Container */}
      <div
        ref={containerRef}
        className={`w-full mx-auto transition-all duration-200 ${
          isOpen
            ? "fixed inset-0 z-[100] bg-bg lg:relative lg:inset-auto lg:z-auto lg:bg-transparent"
            : "relative"
        }`}
      >
        {/* HEADER AREA: Flex wrapper for back button and input */}
        <div
          className={`flex items-center gap-3 ${
            isOpen ? "p-4 border-b border-border lg:p-0 lg:border-none" : ""
          }`}
        >
          {/* Back button: Outside input wrapper for cleaner mobile UI */}
          {isOpen && (
            <button
              onClick={() => setIsOpen(false)}
              className="lg:hidden p-1 text-zinc-500 hover:text-text transition-colors"
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
          )}

          <div className="relative flex-1 group">
            <Search className="absolute md:left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-500 group-focus-within:text-text transition-colors" />

            <input
              type="text"
              placeholder="Search by token name or symbol"
              className="w-full lg:border lg:border-border rounded-full py-2 md:py-2.5 pl-12 pr-10 truncate text-text outline-none md:focus:border-zinc-500 lg:focus:ring-1 md:focus:ring-border transition-all bg-bg"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => query.length >= 2 && setIsOpen(true)}
            />

            {query && (
              <button
                onClick={() => {
                  setQuery("");
                  setResults([]);
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-text transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* RESULTS: Full screen on mobile/tablet, dropdown on desktop */}
        {isOpen && query.length >= 2 && (
          <div
            className="
            w-full bg-bg overflow-hidden animate-in fade-in duration-200
            lg:absolute lg:mt-2 lg:border lg:border-border lg:rounded-3xl lg:z-50 lg:shadow-[0_20px_50px_rgba(0,0,0,0.5)] lg:slide-in-from-top-2
            flex flex-col h-[calc(100vh-80px)] lg:h-auto lg:max-h-[450px]
          "
          >
            <div className="flex-1 overflow-y-auto p-2 custom-scrollbar">
              {loading ? (
                <div className="flex items-center justify-center py-20 text-zinc-500 gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                  <span className="text-sm font-medium">
                    Scanning tokens...
                  </span>
                </div>
              ) : results.length > 0 ? (
                results.map((token) => (
                  <SearchResultRow
                    key={token.id || token.tokenAddress}
                    token={token}
                  />
                ))
              ) : (
                <div className="py-20 text-center">
                  <p className="text-sm text-zinc-400">
                    No tokens found for "{query}"
                  </p>
                  <p className="text-xs text-zinc-600 mt-1">
                    Try a different name or symbol
                  </p>
                </div>
              )}
            </div>

            <div className="bg-bg-secondary p-4 lg:p-2.5 border-t border-border text-[10px] text-zinc-500 text-center font-medium tracking-wider">
              END OF RESULT
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
