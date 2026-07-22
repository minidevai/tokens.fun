"use client";

/**
 * Clanker fee admin — shows the connected wallet's claimable WETH (aggregated
 * across all their Clanker tokens, which is how the FeeLocker works) and a claim
 * button. Rendered for protocol='clanker' tokens. The platform's fee cron also
 * claims automatically; this is a manual pull + visibility.
 */
import { formatEther } from "viem";
import { useClankerAdmin } from "@/hooks/useClankerAdmin";

export default function ClankerAdminPanel() {
  const { address, claimableWei, loading, claiming, error, refresh, claim } = useClankerAdmin();
  const claimable = Number(formatEther(claimableWei));

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">Your LP fee rewards (Clanker)</h3>
          <p className="text-xs text-white/50">
            Fees accrue in WETH and are claimed automatically by the platform. You can also claim
            your share manually. This is your total claimable across all your Clanker tokens.
          </p>
        </div>
        <button
          onClick={() => void refresh()}
          className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/70 hover:bg-white/5"
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && <p className="mb-3 text-xs text-red-400">{error}</p>}

      {!address ? (
        <p className="text-xs text-white/40">Connect your wallet to see and claim your fees.</p>
      ) : (
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-lg tabular-nums text-white">{claimable.toFixed(6)} WETH</div>
            <div className="truncate font-mono text-[11px] text-white/40">claimable to {address}</div>
          </div>
          <button
            onClick={() => void claim()}
            disabled={claimableWei === BigInt(0) || claiming}
            className="rounded-lg bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {claiming ? "Claiming…" : "Claim WETH"}
          </button>
        </div>
      )}
    </div>
  );
}
