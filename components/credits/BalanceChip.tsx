"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useEarnKit } from "@/hooks/useEarnKit";
import TopUpDialog from "@/components/top-up-dialog";

/**
 * Combined navbar credits control.
 * Shows a compact "AI credits" badge and expands into a small menu where
 * users can top up or refresh their balance.
 */

export default function BalanceChip() {
  const {
    earnKit,
    walletAddress,
    balance,
    isBalanceLoading,
    refetchBalance,
  } = useEarnKit();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const credits = earnKit && walletAddress ? balance?.credits ?? "0" : "0";
  const display = isBalanceLoading ? "..." : credits;
  const compactDisplay = formatCredits(display);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="inline-flex h-[44px] items-center gap-2 rounded-full border border-border bg-background px-4 text-foreground transition-colors hover:border-border-hover cursor-pointer"
      >
        <span className="flex shrink-0 items-center justify-center text-foreground">
          <Sparkles className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <span className="text-[18px] font-semibold leading-none tracking-[-0.02em] text-foreground">
          {walletAddress ? compactDisplay : "Credits"}
        </span>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-[280px] rounded-[2rem] border border-border bg-background shadow-2xl overflow-hidden z-40">
          <div className="px-4 py-4 border-b border-border bg-secondary/30">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Credits
                </p>
                <p className="text-xs text-foreground/60">
                  Top up with ETH or MINI
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="rounded-[1.5rem] border border-border bg-secondary/40 px-4 py-3">
              <p className="text-[11px] uppercase tracking-[0.16em] text-foreground/50">
                Available
              </p>
              <p className="mt-1 text-xl font-semibold text-foreground">
                {walletAddress ? `${compactDisplay} Credits` : "Connect wallet"}
              </p>
            </div>

            {earnKit && walletAddress ? (
              <>
                <TopUpDialog
                  activeAgent={earnKit}
                  feeModelType="credit-based"
                  onSuccess={() => refetchBalance()}
                >
                  <button
                    type="button"
                    className="w-full rounded-full bg-foreground px-4 py-3 text-sm font-medium text-background hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Top Up Credits
                  </button>
                </TopUpDialog>
                <button
                  type="button"
                  onClick={() => refetchBalance()}
                  className="w-full rounded-full border border-border px-4 py-3 text-sm font-medium text-foreground hover:border-border-hover transition-colors cursor-pointer"
                >
                  Refresh Balance
                </button>
              </>
            ) : earnKit ? (
              <p className="rounded-[1.25rem] border border-border bg-secondary/30 px-4 py-3 text-sm text-foreground/70">
                Connect your wallet to view your balance and top up credits.
              </p>
            ) : (
              <p className="rounded-[1.25rem] border border-border bg-secondary/30 px-4 py-3 text-sm text-foreground/70">
                Credits are currently unavailable here, but the button stays in
                place in the navbar.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatCredits(value: string) {
  const numeric = Number(value);

  if (!Number.isFinite(numeric)) return value;

  return numeric.toLocaleString("en-US", {
    maximumFractionDigits: numeric % 1 === 0 ? 0 : 2,
  });
}
