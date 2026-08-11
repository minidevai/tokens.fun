import { getChain, isSupportedChain } from "./registry";

/**
 * Human name for a chain id.
 *
 * Registry-driven on purpose: CoinDetailsPage hardcoded 8453/4663/10143 and fell
 * through to "Unknown", so Arbitrum coins displayed "Unknown" despite Arbitrum
 * being a first-class supported chain. Adding a chain to the registry should be
 * enough — no component should carry its own copy of this list.
 */
export function chainLabel(chainId: number | undefined | null): string {
  if (typeof chainId !== "number" || !isSupportedChain(chainId)) return "Unknown";
  return getChain(chainId).label;
}
