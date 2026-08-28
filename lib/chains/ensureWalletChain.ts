/**
 * Put an EIP-1193 wallet on `chainId`, or throw saying why it could not be done.
 *
 * Why this exists: admin writes build a walletClient that DECLARES the token's
 * chain (`getChain(chainId).viemChain`) while never asking the wallet to move.
 * A Robinhood coin's "Claim" therefore signed nothing and died inside viem with
 * "The current chain of the wallet (id: 8453) does not match the target chain for
 * the transaction (id: 4663 - Robinhood Chain)".
 *
 * The chain is an ARGUMENT here, deliberately. The Base-only ensure helpers force
 * every wallet to 8453, which on a Robinhood token is not a missing switch but a
 * switch to the wrong chain — the same ChainMismatchError, one step later.
 */
import { getChain } from "@/lib/chains/registry";

/** The subset of EIP-1193 we need. */
export interface Eip1193Like {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

/** EIP-1193 errors carry a numeric code; 4902 means "chain not added". */
function errorCode(e: unknown): number | undefined {
  return typeof e === "object" && e !== null ? (e as { code?: number }).code : undefined;
}

const readChainId = async (provider: Eip1193Like): Promise<number | null> => {
  try {
    const raw = await provider.request({ method: "eth_chainId" });
    return typeof raw === "string" ? parseInt(raw, 16) : null;
  } catch {
    return null;
  }
};

export async function ensureWalletChain(provider: Eip1193Like, chainId: number): Promise<void> {
  // getChain throws on an unknown id — better than prompting for a chain we
  // cannot describe and then sending a transaction into it.
  const c = getChain(chainId);
  const hex = `0x${chainId.toString(16)}`;

  const current = await readChainId(provider);
  if (current === chainId) return;
  if (current === null) {
    throw new Error(
      `Could not read which network your wallet is on. Please switch it to ${c.label} and try again.`,
    );
  }

  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    return;
  } catch (switchError) {
    if (errorCode(switchError) !== 4902) {
      throw new Error(`Please switch your wallet to ${c.label} and try again.`);
    }
  }

  // 4902: the wallet has never heard of this chain. Offer to add it. rpcUrl is the
  // browser-safe URL (NEXT_PUBLIC_*/public fallback), never the server Alchemy key.
  try {
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hex,
          chainName: c.label,
          nativeCurrency: c.viemChain.nativeCurrency ?? { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [c.rpcUrl],
          blockExplorerUrls: [c.explorerTokenUrl("").replace(/\/token\/$/, "")],
        },
      ],
    });
  } catch {
    throw new Error(`Could not add ${c.label} to your wallet. Please add it manually and try again.`);
  }

  // Adding is not selecting. Some wallets register the chain without switching to
  // it; returning success there sends the write straight back into the mismatch
  // this guard exists to prevent. Ask once more now that the chain is known —
  // otherwise the FIRST claim from any wallet that had never heard of the chain
  // still fails, which is exactly the wallet this branch exists for.
  if ((await readChainId(provider)) === chainId) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch {
    /* fall through to the verify below, which produces the user-facing message */
  }
  if ((await readChainId(provider)) === chainId) return;

  throw new Error(
    `${c.label} was added to your wallet but is not selected. Please switch to it and try again.`,
  );
}
