/**
 * Is the platform gas wallet able to sponsor a deploy on a given chain?
 *
 * The sponsored-launch flow deploys from the gas wallet and it pays the gas. If
 * that wallet is empty on the target chain the deploy reverts out-of-gas and the
 * endpoint 500s — blocking the user. This gate lets `evaluateSponsorship` route a
 * low/empty gas wallet to `eligible: false`, so the client falls back to a
 * user-signed launch (the user pays their own gas) instead of hard-failing.
 *
 * Every failure mode returns "low" (true): no wallet configured, balance under the
 * floor, or the balance read errored. That fails SAFE — we never commit a user to
 * a sponsored deploy we can't be confident will land.
 */
import { createPublicClient, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getChain } from "@/lib/chains/registry";

/**
 * Minimum gas-wallet balance (wei) required to route a launch through the
 * sponsored flow. ~one Clanker deploy plus margin for gas spikes. Below this we
 * fall back to a user-signed launch. Env-overridable (SPONSOR_MIN_GAS_WEI).
 */
export const SPONSOR_MIN_GAS_WEI: bigint = (() => {
  const raw = process.env.SPONSOR_MIN_GAS_WEI;
  if (raw && /^\d+$/.test(raw)) return BigInt(raw);
  return BigInt("300000000000000"); // 0.0003 ETH
})();

/** Derive the gas wallet address from its key (server-only). Null when unset/invalid. */
export function getGasWalletAddress(): Address | null {
  const k = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY;
  if (!k) return null;
  try {
    return privateKeyToAccount((k.startsWith("0x") ? k : `0x${k}`) as `0x${string}`).address;
  } catch {
    return null;
  }
}

export type BalanceReader = (address: Address, chainId: number) => Promise<bigint>;

/** Default on-chain balance read (viem, via the chain's registry RPC). */
async function defaultReadBalance(address: Address, chainId: number): Promise<bigint> {
  const c = getChain(chainId);
  const client = createPublicClient({
    chain: c.viemChain,
    transport: http(c.rpcUrl, { timeout: 8_000 }),
  });
  return client.getBalance({ address });
}

/**
 * True when the gas wallet can't be relied on to sponsor a deploy on `chainId`.
 * Fails safe (returns true) on a missing wallet or a failed balance read, so a
 * launch is never routed into a sponsored deploy we can't fund/verify.
 */
export async function isGasWalletLow(
  chainId: number,
  readBalance: BalanceReader = defaultReadBalance,
): Promise<boolean> {
  const addr = getGasWalletAddress();
  if (!addr) return true;
  try {
    const balance = await readBalance(addr, chainId);
    return balance < SPONSOR_MIN_GAS_WEI;
  } catch {
    return true;
  }
}
