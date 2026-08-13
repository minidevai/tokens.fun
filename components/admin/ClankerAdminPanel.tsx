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
    <div className="flex-1 flex flex-col justify-center">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-title font-bold text-2xl text-foreground">Claim Rewards</h2>
          <p className="text-xs text-muted-foreground mt-1">
            One click pays out every beneficiary — platform, creator, and MINI
            buyback. Fees accrue in each pool&apos;s paired token, and Clanker&apos;s
            locker holds a recipient&apos;s balance per token across ALL their coins,
            so these figures are their totals, not this coin&apos;s alone. Anyone can
            trigger it.
          </p>
        </div>
        <button
          onClick={() => void refresh()}
          className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-gray-50 disabled:opacity-50"
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {mine && error && <p className="mb-3 text-xs text-red-500 break-words">{error}</p>}
      {mine && txHash && (
        <a
          href={getChain(clanker.chainId).explorerTxUrl(txHash)}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-3 block text-xs text-primary hover:underline break-all"
        >
          Claim submitted: {txHash.slice(0, 14)}… ↗
        </a>
      )}

      {!address ? (
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 text-center">
          <p className="text-sm text-muted-foreground">
            Connect your wallet to see and claim your fees.
          </p>
        </div>
      ) : (
        <div className="bg-gray-50 border border-border rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-2xl font-bold tabular-nums text-foreground break-words">
              {totalText}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              claimable across all beneficiaries · all their coins, not just this one
              {claimable.length > 0 && <> · your share {yourShareText}</>}
            </div>
          </div>
          <button
            onClick={() => void claim()}
            disabled={nothingToClaim || busy === "claim-fees"}
            className="shrink-0 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
          >
            {busy === "claim-fees" ? "Claiming…" : "Claim for all"}
          </button>
        </div>
      )}
    </div>
  );
}
