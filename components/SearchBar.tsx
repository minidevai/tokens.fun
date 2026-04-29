"use client";

import React, { useState, useRef, useEffect } from "react";
import { Search, Loader2, X, ArrowLeft } from "lucide-react";
import { useClickAway } from "react-use";
import { useDebounce } from "use-debounce";
import SearchResultRow from "./SearchResultRow";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";

export default function SearchBar() {
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebounce(query, 300);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  // Lock scroll on mobile when search is open
  useEffect(() => {
    if (isOpen && window.innerWidth < 1024) {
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

  // Content shared between Mobile View and Desktop Dialog
  const SearchResultsContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-2 custom-scrollbar min-h-[300px]">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-zinc-500 gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
            <span className="text-sm font-medium">Scanning tokens...</span>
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
      <div className="bg-bg pt-4 border-t border-border text-xs text-zinc-500 text-center font-medium">
        END OF RESULT
      </div>
    </div>
  );

  return (
    <div className="">
      {/* 1. MOBILE/TABLET UI (Stays the same) */}
      <div
        ref={containerRef}
        className={`w-full mx-auto transition-all duration-200 lg:hidden ${
          isOpen ? "fixed inset-0 z-[100] bg-bg" : "relative"
        }`}
      >
        <div
          className={`flex items-center gap-3 ${isOpen ? "p-4 border-b border-border" : ""}`}
        >
          {isOpen && (
            <button
              onClick={() => setIsOpen(false)}
              className="p-1 text-zinc-500"
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
          )}
          <div className="relative flex-1 group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-500" />
            <input
              type="text"
              placeholder="Search tokens..."
              className="w-full rounded-full pl-12 pr-10 outline-none bg-bg"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => query.length >= 2 && setIsOpen(true)}
            />
          </div>
        </div>
        {isOpen && query.length >= 2 && <SearchResultsContent />}
      </div>

      {/* 2. DESKTOP UI (Dialog Trigger) */}
      <div className="hidden lg:block relative w-full mx-auto">
        {/* Desktop Search Dialog */}
        <Dialog
          open={isOpen && window.innerWidth >= 1024}
          onOpenChange={setIsOpen}
        >
          <DialogTrigger asChild>
            <div
              className="flex items-center justify-center w-10 h-10 md:w-11 md:h-11 border border-border rounded-full hover:bg-accent hover:border-border-hover transition-all duration-200"
              aria-label="Search"
            >
              <Search className="w-5 h-5" />
            </div>
            <div className="lg:hidden relative group">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-500 group-focus-within:text-text transition-colors" />
              <input
                type="text"
                placeholder="Search on Tokens"
                className="w-full border border-border rounded-full py-2.5 pl-12 pr-10 text-text outline-none focus:border-zinc-500 focus:ring-1 focus:ring-border transition-all bg-bg/50"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setIsOpen(true)}
              />
            </div>
          </DialogTrigger>

          <DialogContent className="!max-w-3xl h-[75vh] overflow-hidden bg-bg !rounded-[2rem] py-4">
            <div className="p-4 border-b border-border flex items-center gap-3">
              <Search className="h-5 w-5 text-zinc-500" />
              <input
                autoFocus
                type="text"
                placeholder="Search by token name or symbol"
                className="flex-1 bg-transparent outline-none text-lg"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <SearchResultsContent />
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
