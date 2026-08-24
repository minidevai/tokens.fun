/**
 * Per-chain RPC transport for server-signed launches.
 *
 * Both server deploy paths (`/api/v1/deploy` and the sponsored launch via
 * `gasWalletDeploy`) need the same thing: the registry's primary RPC for a chain
 * plus public endpoints to fail over to. That list lived in two places and drifted;
 * this is the single copy.
 *
 *   registry.rpcUrl (Alchemy / configured)  ─┐
 *   PUBLIC_RPC_FALLBACKS[chainId]           ─┴─► viem fallback transport (retry 2)
 */
import { fallback, http, type Transport } from "viem";
import { getChain } from "@/lib/chains/registry";

/**
 * Public endpoints used IN ADDITION to the registry's primary RPC, in order.
 * Kept deliberately short — these are failover, not load balancing.
 */
export const PUBLIC_RPC_FALLBACKS: Record<number, string[]> = {
  8453: [
    "https://mainnet.base.org",
    "https://base.publicnode.com",
    "https://base.llamarpc.com",
    "https://base.drpc.org",
  ],
  // Robinhood primary is Alchemy (registry); official public RPC as failover.
  4663: ["https://rpc.mainnet.chain.robinhood.com"],
  // Arbitrum primary is Alchemy (registry).
  42161: ["https://arb1.arbitrum.io/rpc", "https://arbitrum.publicnode.com"],
};

/**
 * SERVER-only RPC override per chain, tried ahead of the registry's primary.
 *
 * The registry resolves `rpcUrl` for both browser and server, so it has to put
 * `NEXT_PUBLIC_*` first — that is the only var a browser can see. On the server
 * that ordering is backwards: a `NEXT_PUBLIC_*` value (public, rate-limited, and
 * whatever the frontend happens to use) would carry gas-wallet MINTS. These
 * modules only ever run server-side, so prefer the server-only var explicitly
 * and don't depend on `NEXT_PUBLIC_*` being unset in the deploy environment.
 */
const SERVER_RPC_ENV: Record<number, string | undefined> = {
  8453: process.env.BASE_RPC_URL,
  4663: process.env.ROBINHOOD_RPC_URL,
  42161: process.env.ARBITRUM_RPC_URL,
};

/** Every RPC URL to try for a chain, primary first. */
export function chainRpcUrls(chainId: number): string[] {
  const serverPrimary = SERVER_RPC_ENV[chainId];
  const registryPrimary = getChain(chainId).rpcUrl;
  const fallbacks = PUBLIC_RPC_FALLBACKS[chainId] ?? [];
  // De-dupe: the registry's primary is sometimes the public endpoint already.
  return [...new Set([serverPrimary, registryPrimary, ...fallbacks].filter(Boolean))] as string[];
}

/** Fallback transport across a chain's RPCs, 60s per-request timeout. */
export function chainTransport(chainId: number): Transport {
  return fallback(
    chainRpcUrls(chainId).map((url) => http(url, { timeout: 60_000 })),
    { retryCount: 2 },
  );
}
