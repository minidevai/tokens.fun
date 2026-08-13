"use client";

/**
 * Clanker "Claim Vaulted Tokens" card — the token's vault allocation, how much is
 * currently claimable (past the cliff / vesting curve), and a claim button gated to
 * the vault admin. Presentational: shares useClankerAdmin state.
 */
import { formatUnits } from "viem";
import type { ClankerAdmin } from "@/hooks/useClankerAdmin";
import { getChain } from "@/lib/chains/registry";

function fmt(amount: bigint, decimals = 18) {
  const n = Number(formatUnits(amount, decimals));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}k`;
  return n.toFixed(2);
}

export default function ClankerVaultCard({
  clanker,
  symbol,
}: {
  clanker: ClankerAdmin;
  symbol?: string;
}) {
  const { address, vault, isVaultAdmin, busy, error, txHash, resultFor, claimVault } = clanker;
  const sym = symbol ? symbol.toUpperCase() : "tokens";
  const mine = resultFor === "claim-vault";

  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-title font-bold text-2xl text-foreground">Claim Vaulted Tokens</h2>

      {mine && error && <p className="text-xs text-red-500 break-words">{error}</p>}
      {mine && txHash && (
        <a
          href={getChain(clanker.chainId).explorerTxUrl(txHash)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-primary hover:underline break-all"
        >
          Claim submitted: {txHash.slice(0, 14)}… ↗
        </a>
      )}

      {!address ? (
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 text-center">
          <p className="text-sm text-muted-foreground">
            Connect your wallet to check vaulted tokens.
          </p>
        </div>
      ) : !vault ? (
        <div className="bg-gray-100 rounded-xl py-5 text-center text-sm text-muted-foreground">
          No vault configured for this token.
        </div>
      ) : (
        <>
          <div className="bg-gray-50 border border-border rounded-xl p-4 text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total vaulted</span>
              <span className="font-medium">{fmt(vault.amountTotal)} {sym}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Already claimed</span>
              <span className="font-medium">{fmt(vault.amountClaimed)} {sym}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Available now</span>
              <span className="font-medium text-primary">{fmt(vault.available)} {sym}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Lockup ends</span>
              <span className="font-medium">
                {vault.lockupEnd > 0 ? new Date(vault.lockupEnd * 1000).toLocaleDateString() : "N/A"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Vesting ends</span>
              <span className="font-medium">
                {vault.vestingEnd > 0 ? new Date(vault.vestingEnd * 1000).toLocaleDateString() : "N/A"}
              </span>
            </div>
          </div>

          {isVaultAdmin ? (
            <button
              onClick={() => void claimVault()}
              disabled={vault.available === BigInt(0) || busy === "claim-vault"}
              className="w-full bg-primary text-white font-semibold py-3 rounded-full hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:text-muted-foreground disabled:cursor-not-allowed"
            >
              {busy === "claim-vault"
                ? "Claiming…"
                : vault.available === BigInt(0)
                  ? "Nothing to claim yet"
                  : `Claim ${fmt(vault.available)} ${sym}`}
            </button>
          ) : (
            <p className="text-center py-2 text-amber-600 text-sm">
              Only the vault admin can claim.
            </p>
          )}
        </>
      )}
    </div>
  );
}
