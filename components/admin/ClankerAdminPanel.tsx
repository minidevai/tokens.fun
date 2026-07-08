"use client";

/**
 * Arbitrum/Clanker fee-claim panel. Rendered by AdminPageClient for Arbitrum
 * tokens instead of the Doppler admin UI ("the switch renders the new arb UI").
 *
 * Two-step flow: Collect (harvest pool fees → fee locker) then Claim (withdraw
 * your accrued WETH). Mirrors what was verified on Arbitrum mainnet.
 */
import { useClankerAdmin } from "@/hooks/useClankerAdmin";
import { getExplorerTokenUrl } from "@/lib/chains/registry";

export function ClankerAdminPanel({
  tokenAddress,
  symbol,
}: {
  tokenAddress: string;
  symbol: string;
}) {
  const { availableWeth, loading, busy, txHash, error, collect, claim } =
    useClankerAdmin(tokenAddress);

  const claimable = parseFloat(availableWeth || "0");

  return (
    <div className="rounded-3xl border border-border bg-background p-6">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-lg font-semibold">Fees (Arbitrum · Clanker)</h3>
        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
          Arbitrum
        </span>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        All fees are paid in WETH. First <strong>Collect</strong> to harvest pool
        fees, then <strong>Claim</strong> your share.
      </p>

      <div className="rounded-2xl bg-muted/40 p-4 mb-4">
        <div className="text-xs text-muted-foreground">Claimable (WETH)</div>
        <div className="text-2xl font-semibold tabular-nums">
          {loading ? "…" : claimable.toLocaleString(undefined, { maximumFractionDigits: 8 })}
        </div>
      </div>

      <div className="flex gap-3">
        <button
          onClick={collect}
          disabled={busy}
          className="flex-1 rounded-full border border-border py-2.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          {busy ? "Working…" : "Collect fees"}
        </button>
        <button
          onClick={claim}
          disabled={busy || claimable <= 0}
          className="flex-1 rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Working…" : "Claim WETH"}
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {txHash && (
        <a
          href={getExplorerTokenUrl(42161, tokenAddress)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 block text-sm text-primary underline"
        >
          View {symbol} on Arbiscan
        </a>
      )}
    </div>
  );
}
