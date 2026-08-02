/**
 * Deploy a Clanker token from the PLATFORM gas wallet (gasless / sponsored launch),
 * chain-aware for Base AND Robinhood. The gas wallet signs + pays; the creator's
 * wallet is the token admin + 40% reward recipient. Returns the minted token +
 * the reward split (the caller persists the row via buildSponsoredTokenRow, which
 * stores the CREATOR as deployer — never this gas wallet).
 *
 * Isolated from the route so the route's auth/gate logic is unit-testable without a
 * real chain or the gas-wallet key (tests mock this module).
 */
import { createWalletClient, createPublicClient, fallback, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getChain } from "@/lib/chains/registry";
import { buildClankerRewardRecipients, type ClankerRewardRecipient } from "@/lib/launch/clankerRewards";
import { buildClankerConfig } from "@/lib/launch/clankerConfig";
import { deployClankerToken } from "@/lib/launch/clankerDeploy";

export interface GasWalletDeployParams {
  chainId: number;
  name: string;
  symbol: string;
  tokenURI: string;
  image?: string;
  description?: string;
  creatorWallet: Address; // token admin + 40% reward recipient
  platformWallet: Address;
  miniWallet: Address;
  vault?: { percentage: number; lockupDays: number; vestingDays?: number; recipient: Address };
}

export interface GasWalletDeployResult {
  tokenAddress: Address;
  txHash: Hex;
  rewardRecipients: ClankerRewardRecipient[];
}

// Public RPC fallbacks per chain, in addition to the registry's primary RPC.
const RPC_FALLBACKS: Record<number, string[]> = {
  8453: ["https://mainnet.base.org", "https://base.publicnode.com", "https://base.llamarpc.com"],
  // Robinhood primary is Alchemy (registry). Fall back to the official public RPC
  // so a gas-wallet deploy still lands if Alchemy is briefly unavailable.
  4663: ["https://rpc.mainnet.chain.robinhood.com"],
  // Arbitrum primary is Alchemy (registry). Public Arbitrum RPCs as fallback.
  42161: ["https://arb1.arbitrum.io/rpc", "https://arbitrum.publicnode.com"],
};

export async function deployClankerWithGasWallet(
  params: GasWalletDeployParams,
): Promise<GasWalletDeployResult> {
  const key = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("TOKENS_GAS_WALLET_PRIVATE_KEY not configured");

  const chain = getChain(params.chainId);
  const account = privateKeyToAccount(key);
  const rpcUrls = [chain.rpcUrl, ...(RPC_FALLBACKS[params.chainId] ?? [])];
  const transport = fallback(rpcUrls.map((u) => http(u, { timeout: 60_000 })), { retryCount: 2 });
  const publicClient = createPublicClient({ chain: chain.viemChain, transport });
  const walletClient = createWalletClient({ account, chain: chain.viemChain, transport });

  const rewardRecipients = buildClankerRewardRecipients({
    platform: params.platformWallet,
    creator: params.creatorWallet,
    miniBuyback: params.miniWallet,
  });

  const config = buildClankerConfig({
    name: params.name.trim(),
    symbol: params.symbol.trim().toUpperCase(),
    tokenURI: params.tokenURI,
    image: params.image || params.tokenURI,
    creator: params.creatorWallet,
    recipients: rewardRecipients,
    chainId: params.chainId,
    ...(params.vault ? { vault: params.vault } : {}),
    metadata: { description: params.description },
  });

  // SINGLE attempt — deploying is NOT idempotent (each call mints a NEW token). A
  // retry after a tx that already broadcast (e.g. the send succeeded but the receipt
  // read timed out) would deploy a second/third token and multiply the gas spend for
  // one request. On failure we surface the error; the caller does not auto-retry.
  const result = await deployClankerToken(config, { walletClient, publicClient });
  return { tokenAddress: result.tokenAddress, txHash: result.txHash, rewardRecipients };
}
