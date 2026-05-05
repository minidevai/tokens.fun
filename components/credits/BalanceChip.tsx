"use client";

import { useEarnKit } from "@/hooks/useEarnKit";
import TopUpDialog from "@/components/top-up-dialog";

/**
 * Navbar chip: "N Credits" pill + "Top Up" trigger.
 * Mirrors minidev-web's BalanceDisplay in tokens.fun visual language
 * (rounded-full pills, foreground/background tokens, Funnel font).
 *
 * Renders nothing when:
 *   - EarnKit isn't configured (CREDS_OFF or env missing)
 *   - User isn't connected (NavConnectWalletButton covers that surface)
 *
 * Uses the existing TopUpDialog at components/top-up-dialog.tsx which
 * supports both ETH and MINI token payment paths.
 */

export default function BalanceChip() {
  const { earnKit, walletAddress, ready, balance, isBalanceLoading, refetchBalance } =
    useEarnKit();

  if (!earnKit || !ready || !walletAddress) return null;

  const credits = balance?.credits ?? "0";
  const display = isBalanceLoading ? "…" : credits;

  return (
    <div className="flex items-center gap-2">
      <div className="hidden sm:flex items-center px-3 h-[6vh] rounded-full border border-border bg-background text-foreground/80 text-sm font-medium">
        <span>{display} Credits</span>
      </div>
      <TopUpDialog
        activeAgent={earnKit}
        feeModelType="credit-based"
        onSuccess={() => refetchBalance()}
      >
        <button
          type="button"
          className="font-normal text-foreground bg-background border border-border rounded-full px-3 md:px-4 h-[6vh] inline-flex items-center cursor-pointer hover:border-border-hover"
        >
          <span className="text-sm">Top Up</span>
        </button>
      </TopUpDialog>
    </div>
  );
}
