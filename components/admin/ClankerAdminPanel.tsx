"use client";

/**
 * Clanker "Claim Rewards" card — what the connected wallet can claim, per
 * numeraire (the FeeLocker aggregates each recipient's fees across all their
 * Clanker pools, keyed by fee token) plus a claim button. Presentational: the
 * shared useClankerAdmin state is passed in so every Clanker admin card reads one
 * source of truth.
 *
 * Fees accrue in the pool's PAIRED token, so a MINI-paired coin pays out in MINI.
 * This card must never label a figure "WETH" — the symbol comes from the balance.
 *
 * The figures are NOT scoped to this coin, and the copy must not imply they are:
 * `feesToClaim[recipient][feeToken]` aggregates every pool that recipient earns
 * from, and the locker exposes no per-pool claim. A creator with three coins sees
 * one total on all three pages, and claiming from any of them drains it.
 *
 * Uses the app's semantic color tokens (foreground / muted-foreground / primary)
 * so it reads correctly on the light admin surface — never hardcode text-white.
 */
import type { ClankerAdmin } from "@/hooks/useClankerAdmin";
import { formatClaimable } from "@/lib/launch/clankerClaimable";
import { getChain } from "@/lib/chains/registry";

export default function ClankerAdminPanel({ clanker }: { clanker: ClankerAdmin }) {
  const {
    address, claimable, totalClaimable, nothingToClaim,
    loading, busy, error, txHash, resultFor, refresh, claim,
  } = clanker;
  const totalText = formatClaimable(totalClaimable);
  const yourShareText = formatClaimable(claimable);
  const mine = resultFor === "claim-fees"; // only surface feedback from this card's action

  return (
    <div className="flex-1 flex flex-col">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-title font-semibold text-sm text-foreground">
          Trading fees
        </h3>
        <button
          onClick={() => void refresh()}
          className="shrink-0 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
          disabled={loading}
        >
          {loading ? "…" : "Refresh"}
        </button>
      </div>

      {mine && error && (
        <p className="mb-2 text-[11px] text-red-500 break-words">{error}</p>
      )}
      {mine && txHash && (
        <a
          href={getChain(clanker.chainId).explorerTxUrl(txHash)}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-2 block text-[11px] text-primary hover:underline break-all"
        >
          Claim submitted: {txHash.slice(0, 14)}… ↗
        </a>
      )}

      {!address ? (
        <p className="text-xs text-muted-foreground">
          Connect your wallet to claim your share of trading fees.
        </p>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-lg font-bold tabular-nums text-foreground break-words">
              {totalText}
            </div>
            <div className="text-[10px] text-muted-foreground/70">
              claimable across all your coins, not just this one
              {claimable.length > 0 && <> · your share {yourShareText}</>}
            </div>
          </div>
          <button
            onClick={() => void claim()}
            disabled={nothingToClaim || busy === "claim-fees"}
            className="shrink-0 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
          >
            {busy === "claim-fees" ? "Claiming…" : "Claim"}
          </button>
        </div>
      )}
    </div>
  );
}
