import type { Tokenomics } from "@/types/tokenomics";
import type { VaultData, DevBuyData } from "@/hooks/useTokenData";

/** The token fields the Tokenomics tab reads. */
export interface TokenomicsSource {
  startingMarketCap?: number;
  /** Dev buy recorded at launch, in ETH. Authoritative when present. */
  devBuyEthAmount?: string | null;
  /** Clanker's launch-time vault config — initial intent, not current state. */
  clankerVaultPercentage?: string | null;
  clankerLockupEnd?: number | null;
  clankerVestingEnd?: number | null;
}

const formatDate = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

/**
 * Build the Tokenomics tab's view model.
 *
 * Vault state comes from `vaultData` (an RPC read of the vault contract) with
 * Clanker's launch-time config as fallback. It deliberately takes no holder
 * data: the Moralis-backed /api/holders call was removed, and the vault
 * contract read is the accurate source on its own.
 */
export function buildTokenomics(
  token: TokenomicsSource,
  vaultData?: VaultData | null,
  devBuyData?: DevBuyData | null,
): Tokenomics {
  const startingMarketCap = token.startingMarketCap
    ? `${token.startingMarketCap.toFixed(2)} ETH`
    : "—";

  // The stored launch value wins; the fetched one is a best-effort backfill for
  // tokens that predate the column.
  let devBuy = "—";
  if (token.devBuyEthAmount) {
    devBuy = `${parseFloat(token.devBuyEthAmount).toFixed(4)} ETH`;
  } else if (devBuyData?.devBuyEth !== null && devBuyData?.devBuyEth !== undefined) {
    devBuy = devBuyData.devBuyEth > 0 ? `${devBuyData.devBuyEth.toFixed(4)} ETH` : "0";
  }

  let vaulted = "0%";
  let unlockDate = "N/A";
  let fullyVested = "N/A";
  let warningLabel = "No vault";

  if (vaultData?.hasVault && vaultData.vaultedPercentage) {
    const vaultedPct = parseFloat(vaultData.vaultedPercentage);
    vaulted = `${vaultedPct.toFixed(2)}%`;

    if (vaultData.lockupEnd) unlockDate = formatDate(vaultData.lockupEnd);
    if (vaultData.vestingEnd) fullyVested = formatDate(vaultData.vestingEnd);

    if (vaultData.isLocked) {
      warningLabel = "Creator vault locked";
    } else if (vaultData.isVesting) {
      warningLabel = "Vesting in progress";
    } else if (vaultData.isFullyVested) {
      warningLabel = vaultedPct > 0 ? "Fully vested, unclaimed" : "Fully claimed";
    }
  } else if (token.clankerVaultPercentage) {
    // Launch-time config only — describes intent, not the vault's current state.
    vaulted = `${token.clankerVaultPercentage}%`;
    warningLabel = "Vault configured";

    if (token.clankerLockupEnd) {
      const now = Date.now();
      unlockDate = formatDate(token.clankerLockupEnd);

      if (now < token.clankerLockupEnd * 1000) {
        warningLabel = "Creator vault locked";
      } else if (token.clankerVestingEnd && now < token.clankerVestingEnd * 1000) {
        warningLabel = "Vesting in progress";
      } else {
        warningLabel = "Fully vested";
      }
    }

    if (token.clankerVestingEnd) fullyVested = formatDate(token.clankerVestingEnd);
  }

  return {
    devBuy,
    vaulted,
    unlockDate,
    fullyVested,
    warnings: { status: "ok", label: warningLabel },
    startingMarketCap,
  };
}
