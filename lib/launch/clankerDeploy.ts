/**
 * Clanker v4 deploy executor. Wraps `Clanker.deploy` and normalizes its
 * result to `{ tokenAddress, txHash }`. Before broadcast it throws a plain Error
 * (with the SDK's underlying error as `cause`); once the tx is sent, any failure
 * (receipt timeout, confirmation error, no address) throws a
 * DeployAfterBroadcastError carrying the txHash, since the coin may have minted.
 *
 * Clients are kept loosely typed on purpose — the caller passes viem
 * public/wallet clients (server gas wallet or the user's injected wallet), and
 * we avoid coupling this module to a specific viem Chain/Account generic.
 */
import { Clanker } from "clanker-sdk/v4";
import type { ClankerTokenV4 } from "clanker-sdk";
import type { Address, Hex } from "viem";
import { DeployAfterBroadcastError } from "./deployErrors";

export interface ClankerDeployClients {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  publicClient: any;
}

export interface ClankerDeployResult {
  tokenAddress: Address;
  txHash: Hex;
}

export async function deployClankerToken(
  config: ClankerTokenV4,
  clients: ClankerDeployClients,
): Promise<ClankerDeployResult> {
  const clanker = new Clanker({
    wallet: clients.walletClient,
    publicClient: clients.publicClient,
  });

  const res = await clanker.deploy(config);
  if (res.error) {
    // ClankerError: `message` is a label ("Something went wrong"); the viem error is on `.error`.
    const inner = (res.error as { error?: unknown }).error;
    const detail = inner instanceof Error ? `: ${inner.message}` : "";
    throw new Error(`Clanker deploy failed: ${res.error.message ?? String(res.error)}${detail}`, { cause: inner ?? res.error });
  }
  const txHash = res.txHash as Hex;
  try {
    return { tokenAddress: await confirmTokenAddress(res), txHash };
  } catch (err) {
    throw new DeployAfterBroadcastError(txHash, err);
  }
}

async function confirmTokenAddress(res: { waitForTransaction?: () => Promise<unknown> }): Promise<Address> {
  let tokenAddress: Address | undefined;
  if (typeof res.waitForTransaction === "function") {
    // ClankerResult across versions: either { address } directly or { value: { address }, error }.
    const waited = (await res.waitForTransaction()) as {
      address?: Address;
      value?: { address?: Address };
      error?: { message?: string } | undefined;
    };
    if (waited?.error) {
      throw new Error(
        `Clanker deploy confirmation failed: ${waited.error.message ?? String(waited.error)}`,
      );
    }
    tokenAddress = waited?.address ?? waited?.value?.address;
  }

  if (!tokenAddress) {
    throw new Error("Clanker deploy did not return a token address");
  }
  return tokenAddress;
}
