/**
 * RPC transport for server-signed launches: the server-only BASE_RPC_URL, then the registry's primary
 * (Alchemy), then public Base endpoints to fail over to.
 */
import { fallback, http, type Transport } from "viem";
import { getChain } from "@/lib/chains/registry";

export const PUBLIC_RPC_FALLBACKS: Record<number, string[]> = {
  8453: ["https://mainnet.base.org", "https://base.publicnode.com", "https://base.llamarpc.com", "https://base.drpc.org"],
};

/** Every RPC URL to try for a chain, primary first, de-duplicated. */
export function chainRpcUrls(chainId: number): string[] {
  const server = chainId === 8453 ? process.env.BASE_RPC_URL : undefined;
  return [...new Set([server, getChain(chainId).rpcUrl, ...(PUBLIC_RPC_FALLBACKS[chainId] ?? [])].filter(Boolean))] as string[];
}

/** Fallback transport across a chain's RPCs, 60s per-request timeout. */
export function chainTransport(chainId: number): Transport {
  return fallback(chainRpcUrls(chainId).map((url) => http(url, { timeout: 60_000 })), { retryCount: 2 });
}
