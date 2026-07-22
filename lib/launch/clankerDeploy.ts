/**
 * Clanker v4 deploy executor. Wraps `Clanker.deploy` and normalizes its
 * result to `{ tokenAddress, txHash }`, throwing a plain Error on any failure
 * (SDK deploy error or confirmation error) so callers get uniform handling.
 *
 * Clients are kept loosely typed on purpose — the caller passes viem
 * public/wallet clients (server gas wallet or the user's injected wallet), and
 * we avoid coupling this module to a specific viem Chain/Account generic.
 */
import { Clanker } from "clanker-sdk/v4";
import type { ClankerTokenV4 } from "clanker-sdk";
import type { Address, Hex } from "viem";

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
    // The SDK often collapses the real cause to a generic "Something went wrong".
    // Dig out the underlying viem/wallet error (revert reason, rejected request,
    // gas estimation failure, etc.) and log the full object for the browser console.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const e = res.error as any;
    const detail =
      e?.cause?.shortMessage ||
      e?.cause?.message ||
      e?.shortMessage ||
      e?.details ||
      e?.message ||
      String(res.error);
    console.error("[clankerDeploy] SDK deploy error (full):", res.error);
    throw new Error(`Clanker deploy failed: ${detail}`);
  }
  const txHash = res.txHash as Hex;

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
  return { tokenAddress, txHash };
}
