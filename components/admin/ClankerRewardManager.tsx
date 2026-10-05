"use client";

/**
 * Clanker "Reward management" card — lists the token's on-chain reward positions
 * (recipient + admin + bps) and lets the position's admin move its recipient or
 * admin. Every write is admin-gated on-chain; we also disable controls the caller
 * can't use and label the reason. Presentational: shares useClankerAdmin state.
 */
import { useState } from "react";
import type { ClankerAdmin } from "@/hooks/useClankerAdmin";
import { clankerRewardRoleLabel, earnkitRewardRoleLabel } from "@/lib/launch/clankerRewards";
import { getChain } from "@/lib/chains/registry";

function short(a: string) {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—";
}

export default function ClankerRewardManager({
  clanker,
  source,
}: {
  clanker: ClankerAdmin;
  /** deployed_tokens.source — "earnkit" tokens with 4 slots get EarnKit's own role labels
   * (slot 3 = "Builder Bonus Wallet", not "Referrer Wallet"). */
  source?: string;
}) {
  const { address, positions, isRewardAdmin, busy, error, txHash, resultFor, updateRecipient, updateAdmin } = clanker;
  const roleLabel = source === "earnkit" && positions.length === 4 ? earnkitRewardRoleLabel : clankerRewardRoleLabel;
  // Only surface feedback for THIS card's actions (recipient-*/admin-*).
  const mine = !!resultFor && (resultFor.startsWith("recipient-") || resultFor.startsWith("admin-"));
  // Draft inputs keyed by "recipient-<i>" / "admin-<i>".
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const setDraft = (k: string, v: string) => setDrafts((d) => ({ ...d, [k]: v }));

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="font-title font-bold text-2xl text-foreground">Reward positions</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Each position defines who receives, and who controls, a share of this
          token&apos;s trading fees. You can update the positions you administer.
        </p>
      </div>

      {mine && error && busy === null && (
        <p className="text-xs text-red-500 break-words">{error}</p>
      )}
      {mine && txHash && (
        <a
          href={getChain(clanker.chainId).explorerTxUrl(txHash)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-primary hover:underline break-all"
        >
          Updated — tx {txHash.slice(0, 14)}… ↗
        </a>
      )}

      {!address ? (
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 text-center">
          <p className="text-sm text-muted-foreground">
            Connect your wallet to manage reward positions.
          </p>
        </div>
      ) : positions.length === 0 ? (
        <div className="text-center py-4 text-muted-foreground text-sm">
          No reward positions found for this token.
        </div>
      ) : (
        positions.map((p) => {
          const canEdit = isRewardAdmin(p.index);
          const rKey = `recipient-${p.index}`;
          const aKey = `admin-${p.index}`;
          return (
            <div
              key={p.index}
              className={`border rounded-2xl p-4 ${canEdit ? "border-border-hover bg-gray-50" : "border-border bg-gray-100 opacity-70"}`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-sm text-foreground">
                  {roleLabel(p.index)} · {(p.bps / 100).toFixed(2)}%
                </span>
                {!canEdit && (
                  <span className="text-[11px] text-amber-600">Not admin</span>
                )}
              </div>
              <div className="text-xs text-muted-foreground space-y-0.5 mb-3">
                <div>Recipient: <span className="font-mono">{short(p.recipient)}</span></div>
                <div>Admin: <span className="font-mono">{short(p.admin)}</span></div>
              </div>

              {canEdit && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="New recipient 0x…"
                      value={drafts[rKey] ?? ""}
                      onChange={(e) => setDraft(rKey, e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 bg-secondary border border-border rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      onClick={() => void updateRecipient(p.index, drafts[rKey] ?? "")}
                      disabled={busy === rKey || !drafts[rKey]}
                      className="shrink-0 px-3 py-2 bg-primary text-white text-xs font-semibold rounded-full hover:bg-green-700 disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
                    >
                      {busy === rKey ? "Updating…" : "Set recipient"}
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="New admin 0x…"
                      value={drafts[aKey] ?? ""}
                      onChange={(e) => setDraft(aKey, e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 bg-secondary border border-border rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      onClick={() => void updateAdmin(p.index, drafts[aKey] ?? "")}
                      disabled={busy === aKey || !drafts[aKey]}
                      className="shrink-0 px-3 py-2 border border-border text-muted-foreground text-xs font-semibold rounded-full hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {busy === aKey ? "Updating…" : "Set admin"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Updating the recipient directs all future fees from this position
                    to the new address. Updating the admin transfers control of the
                    position; once changed, you can no longer manage it.
                  </p>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
