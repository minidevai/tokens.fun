/**
 * Chain registry — the single source of truth for every chain the launchpad
 * supports, and which launch protocol each one uses.
 *
 *   Base (8453)     → Doppler  (multicurve + RehypeDopplerHook)
 *   Arbitrum (42161)→ Clanker  (Clanker v4 factory)
 *
 * Everything chain-aware should resolve through here rather than hardcoding
 * a chain id, RPC, explorer, or WETH address inline:
 *   - Privy `supportedChains` wiring (app/providers)
 *   - wallet network switching (useEnsureNetwork)
 *   - block-explorer link helpers
 *   - LaunchProvider selection (doppler vs clanker)
 *   - server-side validation of a token's chain
 *
 * IMPORTANT (financial product): the active chain a client claims is only a UX
 * hint. Any server mutation must re-derive protocol/chain from this registry and
 * the actual on-chain artifact — never trust a client-supplied chainId blindly.
 */

export type LaunchProtocol = "doppler" | "clanker";

export type ChainSlug = "base" | "arbitrum";

export interface BlockExplorer {
  name: string;
  url: string; // no trailing slash
}

export interface ChainConfig {
  chainId: number;
  /** EIP-155 hex form, e.g. "0x2105" — for wallet_switchEthereumChain. */
  chainIdHex: `0x${string}`;
  slug: ChainSlug;
  displayName: string;
  /** Which launch protocol tokens on this chain are created/managed with. */
  protocol: LaunchProtocol;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  /** Public RPC endpoints, in preference order. App may override with env. */
  rpcUrls: string[];
  blockExplorer: BlockExplorer;
  /** Wrapped-native (WETH) address — the default numeraire/paired token. */
  wrappedNative: `0x${string}`;
}

/** Decimal chain id → EIP-155 hex string (e.g. 8453 → "0x2105"). */
export function toChainIdHex(chainId: number): `0x${string}` {
  return `0x${chainId.toString(16)}`;
}

export const CHAINS: Record<number, ChainConfig> = {
  8453: {
    chainId: 8453,
    chainIdHex: toChainIdHex(8453),
    slug: "base",
    displayName: "Base",
    protocol: "doppler",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://mainnet.base.org", "https://base.publicnode.com"],
    blockExplorer: { name: "BaseScan", url: "https://basescan.org" },
    wrappedNative: "0x4200000000000000000000000000000000000006",
  },
  42161: {
    chainId: 42161,
    chainIdHex: toChainIdHex(42161),
    slug: "arbitrum",
    displayName: "Arbitrum",
    protocol: "clanker",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://arb1.arbitrum.io/rpc"],
    blockExplorer: { name: "Arbiscan", url: "https://arbiscan.io" },
    wrappedNative: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
  },
};

export const SUPPORTED_CHAIN_IDS: readonly number[] = Object.values(CHAINS).map(
  (c) => c.chainId,
);

export function isSupportedChainId(chainId: number | undefined | null): boolean {
  return chainId != null && Object.prototype.hasOwnProperty.call(CHAINS, chainId);
}

export function getChainConfig(chainId: number): ChainConfig {
  const config = CHAINS[chainId];
  if (!config) {
    throw new Error(
      `Unsupported chain id: ${chainId}. Supported: ${SUPPORTED_CHAIN_IDS.join(", ")}`,
    );
  }
  return config;
}

export function getChainConfigBySlug(slug: string): ChainConfig {
  const normalized = slug.toLowerCase();
  const config = Object.values(CHAINS).find((c) => c.slug === normalized);
  if (!config) {
    throw new Error(
      `Unsupported chain slug: "${slug}". Supported: ${Object.values(CHAINS)
        .map((c) => c.slug)
        .join(", ")}`,
    );
  }
  return config;
}

/** Convenience: which launch protocol a chain uses (throws if unsupported). */
export function getProtocolForChain(chainId: number): LaunchProtocol {
  return getChainConfig(chainId).protocol;
}

// ── Safe, non-throwing display helpers ──────────────────────────────────────
// Token records may carry chain ids we don't actively support (e.g. legacy
// Monad imports). These never throw — they degrade gracefully for display.

/** Human chain name for a token record. Handles legacy ids; never throws. */
export function getChainDisplayName(chainId: number): string {
  if (CHAINS[chainId]) return CHAINS[chainId].displayName;
  if (chainId === 10143) return "Monad";
  return "Unknown";
}

/** Block-explorer base URL for a chain (Base default for unknown). Never throws. */
export function getExplorerBaseUrl(chainId: number): string {
  return CHAINS[chainId]?.blockExplorer.url ?? "https://basescan.org";
}

export function getExplorerTokenUrl(chainId: number, tokenAddress: string): string {
  return `${getExplorerBaseUrl(chainId)}/token/${tokenAddress}`;
}

export function getExplorerAddressUrl(chainId: number, address: string): string {
  return `${getExplorerBaseUrl(chainId)}/address/${address}`;
}

/** Block-explorer display name (e.g. "BaseScan", "Arbiscan"). Never throws. */
export function getExplorerName(chainId: number): string {
  return CHAINS[chainId]?.blockExplorer.name ?? "Explorer";
}
