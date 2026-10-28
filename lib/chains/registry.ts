/**
 * tokens.fun runs on Base only (v3, 2026-10-28). Robinhood Chain and Arbitrum were retired with the old coins.
 */
import type { Chain } from "viem";
import { base } from "viem/chains";

export interface ChainConfig {
  chainId: number;
  key: "base";
  label: string;
  viemChain: Chain;
  /** Server-only: ALCHEMY_API_KEY never reaches the browser (the app has no client-side chain code). */
  rpcUrl: string;
  geckoTerminalSlug: string;
  explorerTxUrl: (h: string) => string;
  explorerTokenUrl: (a: string) => string;
  explorerAddressUrl: (a: string) => string;
  weth: `0x${string}`;
  /** LpLocker for coins launched after clanker-sdk 4.2.19; older coins sit in older lockers (EarnKit's ledger claims them). */
  clankerLocker: `0x${string}`;
  /** Per-recipient permissionless claim. */
  feeLocker: `0x${string}`;
  /** The dynamic-fee hook v2 enabled on Base's factory. */
  poolHook: `0x${string}`;
  feeType: "dynamic";
}

export const BASE: ChainConfig = {
  chainId: 8453,
  key: "base",
  label: "Base",
  viemChain: base,
  rpcUrl:
    process.env.BASE_RPC_URL ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : "https://mainnet.base.org"),
  geckoTerminalSlug: "base",
  explorerTxUrl: (h) => `https://basescan.org/tx/${h}`,
  explorerTokenUrl: (a) => `https://basescan.org/token/${a}`,
  explorerAddressUrl: (a) => `https://basescan.org/address/${a}`,
  weth: "0x4200000000000000000000000000000000000006",
  clankerLocker: "0xffA37784D619F228D8B379d287a4D7282e500762",
  feeLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68",
  poolHook: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc",
  feeType: "dynamic",
};

export const SUPPORTED_CHAIN_IDS = [8453] as const;
export const DEFAULT_CHAIN_ID = 8453;

export function isSupportedChain(id: number): id is 8453 {
  return id === 8453;
}

/** The chain's config; throws off Base. */
export function getChain(chainId: number): ChainConfig {
  if (chainId !== 8453) throw new Error(`Unsupported chainId: ${chainId}`);
  return BASE;
}
