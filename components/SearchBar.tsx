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
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const containerRef = useRef(null);

  useClickAway(containerRef, () => {
    setIsOpen(false);
    setIsMobileOpen(false);
  });

  // Lock scroll on mobile when search is open
  useEffect(() => {
    if ((isOpen || isMobileOpen) && window.innerWidth < 1024) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
  }, [isOpen, isMobileOpen]);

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
    <div className="md:mx-3.5">
      <div ref={containerRef} className="relative">
        {/* MOBILE TRIGGER BUTTON: Visible only on < md devices */}
        <button
          onClick={() => setIsMobileOpen(true)}
          className="md:hidden flex items-center px-3 md:px-2.5 min-h-[40px] md:min-h-[44px] border border-border rounded-full hover:border-gray-400 transition-colors duration-200"
        >
          <Search className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6" />
        </button>

        {/* INPUT WRAPPER: Handles both mobile overlay and desktop layout */}
        <div
          className={`
          ${isMobileOpen ? "fixed inset-0 z-[100] bg-bg p-4 flex flex-col" : "hidden md:flex"}
          md:relative md:inset-auto md:z-auto md:bg-transparent md:w-full
        `}
        >
          <div className="flex items-center gap-3 w-full">
            {isMobileOpen && (
              <button
                onClick={() => setIsMobileOpen(false)}
                className="p-1 text-zinc-500"
              >
                <ArrowLeft className="h-6 w-6" />
              </button>
            )}

            <div className="relative flex-1 group">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-500 group-focus-within:text-text" />
              <input
                type="text"
                placeholder="Search tokens..."
                className="w-full border border-border rounded-full py-2.5 pl-12 pr-10 text-text outline-none focus:border-zinc-500 bg-bg"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setIsOpen(true)}
              />
            </div>
          </div>

          {/* RESULTS: Logic stays the same */}
          {isOpen && query.length >= 2 && (
            <div className="w-full mt-2 bg-bg overflow-hidden animate-in fade-in duration-200 md:absolute md:border md:border-border md:rounded-3xl md:z-50 md:shadow-[0_20px_50px_rgba(0,0,0,0.5)] flex flex-col h-[calc(100vh-80px)] md:h-auto md:max-h-[450px]">
              <div className="flex-1 overflow-y-auto p-2 custom-scrollbar">
                {loading ? (
                  <div className="flex items-center justify-center py-20 text-zinc-500 gap-3">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Scanning tokens...</span>
                  </div>
                ) : results.length > 0 ? (
                  results.map((token) => (
                    <SearchResultRow
                      key={token.id || token.tokenAddress}
                      token={token}
                    />
                  ))
                ) : (
                  <div className="py-20 text-center text-zinc-400 text-sm">
                    No tokens found
                  </div>
                )}
              </div>
              <div className="bg-bg-secondary p-4 md:p-2.5 border-t border-border text-[10px] text-zinc-500 text-center uppercase tracking-widest">
                End of results
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
