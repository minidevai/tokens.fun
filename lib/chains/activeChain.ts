/**
 * Active-chain selection helpers for the global Base/Arbitrum toggle.
 *
 * The toggle is a UX hint only. Any server mutation must still re-derive the
 * chain/protocol from the on-chain artifact — never trust this value blindly.
 */
import { isSupportedChainId } from "./registry";

export const DEFAULT_CHAIN_ID = 8453; // Base
export const ACTIVE_CHAIN_STORAGE_KEY = "tokensfun.activeChainId";

/**
 * Coerce a stored/raw value into a supported chain id, falling back to Base.
 * Accepts number or numeric string; anything unsupported or unparseable → Base.
 */
export function resolveActiveChainId(raw: unknown): number {
  let n: number;
  if (typeof raw === "number") n = raw;
  else if (typeof raw === "string") n = parseInt(raw, 10);
  else n = NaN;
  return isSupportedChainId(n) ? n : DEFAULT_CHAIN_ID;
}
