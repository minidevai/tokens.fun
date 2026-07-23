/**
 * Active-chain resolution helpers for server code (API routes, read-model).
 *
 * Client-supplied chain values (query params, request bodies) are untrusted —
 * `resolveChain` clamps anything unsupported back to the default (Base) rather than
 * throwing, so a bad `?chain=` never 500s a page. Use `getChain` directly when the
 * chainId is already known-good (e.g. a token's own DB `chainId`).
 */
import {
  getChain,
  isSupportedChain,
  DEFAULT_CHAIN_ID,
  type ChainConfig,
} from "./registry";

/** Resolve a ChainConfig from a possibly-untrusted value; falls back to Base. */
export function resolveChain(input: unknown): ChainConfig {
  const n =
    typeof input === "string"
      ? parseInt(input, 10)
      : typeof input === "number"
        ? input
        : NaN;
  return getChain(isSupportedChain(n) ? n : DEFAULT_CHAIN_ID);
}

/** Map the toggle's chain key ("base" | "robinhood") to a chainId; defaults to Base. */
export function chainKeyToId(key: string | null | undefined): number {
  return key === "robinhood" ? 4663 : DEFAULT_CHAIN_ID;
}
