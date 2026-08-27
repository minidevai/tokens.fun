/**
 * The endpoints the coin/agent detail page fetches on mount.
 *
 * Kept as a pure function so the request set is testable: it is the seam that
 * guards against a metered call quietly reappearing in a hot path.
 *
 * Removed 2026-08-27 along with the Holders and Trades tabs:
 *  - /api/holders    — 2 Moralis calls per request (Base + Arbitrum)
 *  - /api/token-data — DexScreener + Blockscout fan-out
 */
export function buildTokenDataRequests(
  contractAddress: string,
  chainId: number,
): string[] {
  return [
    `/api/vault-info?tokenAddress=${contractAddress}&chainId=${chainId}`,
    `/api/dev-buy?tokenAddress=${contractAddress}`,
  ];
}
