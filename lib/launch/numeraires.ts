/**
 * The token a coin's pool is paired against. tokens.fun launches on Base against WETH only;
 * the stock, MINI and other-chain numeraires were retired with the old coins (v3, 2026-10-28).
 */

export interface Numeraire {
  /** Always lower-cased: compared against DB columns and event args. */
  address: string;
  symbol: string;
  decimals: number;
  chainId: number;
}

export const WETH_BASE = "0x4200000000000000000000000000000000000006";

const BASE_WETH: Numeraire = Object.freeze({ address: WETH_BASE, symbol: "WETH", decimals: 18, chainId: 8453 });

/** Every numeraire admissible on `chainId`: Base WETH, nothing else. */
export function listNumeraires(chainId: number): Numeraire[] {
  return chainId === 8453 ? [BASE_WETH] : [];
}

/** The entry for `address` on `chainId`, or null. Any casing; malformed input is null. */
export function getNumeraire(chainId: number, address: unknown): Numeraire | null {
  if (typeof address !== "string") return null;
  const wanted = address.trim().toLowerCase();
  return listNumeraires(chainId).find((n) => n.address === wanted) ?? null;
}

/** The chain's WETH. Throws off Base. */
export function defaultNumeraire(chainId: number): Numeraire {
  const weth = listNumeraires(chainId)[0];
  if (!weth) throw new Error(`No default numeraire configured for chain ${chainId}`);
  return weth;
}
