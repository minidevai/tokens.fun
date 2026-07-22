"use client";

/**
 * Clanker fee admin — shows each reward recipient's claimable WETH and a claim
 * button. Rendered in place of the Doppler fee section for protocol='clanker'
 * tokens. Claims are permissionless (the fee cron also claims automatically).
 */
import { formatEther } from "viem";
import { useClankerAdmin } from "@/hooks/useClankerAdmin";

const roleForBps = (bps: number): string => {
  if (bps === 5000) return "Platform";
  if (bps === 4500) return "Platform";
  if (bps === 4000) return "Creator";
  if (bps === 1000) return "MINI buyback";
  if (bps === 500) return "Referrer";
  return `${(bps / 100).toFixed(0)}%`;
};

export default function ClankerAdminPanel({
  tokenAddress,
  rewardRecipients,
}: {
  tokenAddress: string;
  rewardRecipients?: { recipient: string; admin: string; bps: number }[];
}) {
  const { rows, loading, claiming, error, refresh, claim } = useClankerAdmin(
    tokenAddress,
    rewardRecipients,
  );

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">LP fee rewards (Clanker)</h3>
          <p className="text-xs text-white/50">
            Fees accrue in WETH and are claimed automatically by the platform. You can also claim manually.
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

      {rows.length === 0 && !loading ? (
        <p className="text-xs text-white/40">No reward recipients recorded for this token.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {rows.map((row) => {
            const claimable = Number(formatEther(row.claimableWei));
            return (
              <div key={row.recipient} className="flex items-center justify-between py-2.5">
                <div className="min-w-0">
                  <div className="text-sm text-white">
                    {roleForBps(row.bps)}{" "}
                    <span className="text-white/40">· {(row.bps / 100).toFixed(0)}%</span>
                  </div>
                  <div className="truncate font-mono text-[11px] text-white/40">{row.recipient}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-sm tabular-nums text-white">{claimable.toFixed(6)} WETH</div>
                    <div className="text-[11px] text-white/40">claimable</div>
                  </div>
                  <button
                    onClick={() => void claim(row.recipient)}
                    disabled={row.claimableWei === BigInt(0) || claiming === row.recipient}
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {claiming === row.recipient ? "Claiming…" : "Claim"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
