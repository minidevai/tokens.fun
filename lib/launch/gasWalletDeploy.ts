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
import { getNumeraire, defaultNumeraire } from "@/lib/launch/numeraires";
import { priceNumeraireChecked } from "@/lib/launch/numerairePrice";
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
  /**
   * The numeraire the creator chose, lower-case. Omitted/empty ⇒ buildClankerConfig
   * applies the chain default (WETH), which is exactly the pre-numeraire behaviour.
   *
   * Without this the sponsored path always minted a WETH pool, so a creator who
   * picked a non-WETH numeraire and qualified for a gasless launch was shown that
   * numeraire's copy and handed
   * a WETH coin. buildClankerConfig re-validates against the allow-list and throws
   * on anything not admitted.
   */
  numeraire?: string;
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

  // The starting tick is a raw price ratio, so a non-WETH numeraire must be
  // repriced or the coin launches mispriced by that numeraire's price ratio (a
  // mispriced launch opened at ~$0.000013 instead of ~$18.6K). WETH short-circuits to
  // 1 with no RPC, so the existing fleet adds no calls and no failure mode.
  const launchNumeraire = params.numeraire
    ? getNumeraire(params.chainId, params.numeraire) ?? defaultNumeraire(params.chainId)
    : defaultNumeraire(params.chainId);
  let ethPerNumeraireUnit: number | undefined;
  if (launchNumeraire.symbol !== "WETH") {
    const priced = await priceNumeraireChecked(launchNumeraire);
    if (!priced) {
      // Fail closed: deploying is irreversible, and defaulting the tick here is
      // exactly the bug this guards against.
      throw new Error(
        `Cannot price ${launchNumeraire.symbol} right now, so the launch tick cannot be set. ` +
          `Refusing to deploy rather than launch at a mispriced tick.`,
      );
    }
    ethPerNumeraireUnit = priced.ethPerUnit;
  }

  const config = buildClankerConfig({
    name: params.name.trim(),
    symbol: params.symbol.trim().toUpperCase(),
    tokenURI: params.tokenURI,
    image: params.image || params.tokenURI,
    creator: params.creatorWallet,
    recipients: rewardRecipients,
    chainId: params.chainId,
    ...(params.vault ? { vault: params.vault } : {}),
    // "" is the picker's initial state and means "not chosen", not "invalid".
    ...(params.numeraire ? { numeraire: params.numeraire } : {}),
    ...(ethPerNumeraireUnit !== undefined ? { ethPerNumeraireUnit } : {}),
    metadata: { description: params.description },
  });

  // SINGLE attempt — deploying is NOT idempotent (each call mints a NEW token). A
  // retry after a tx that already broadcast (e.g. the send succeeded but the receipt
  // read timed out) would deploy a second/third token and multiply the gas spend for
  // one request. On failure we surface the error; the caller does not auto-retry.
  const result = await deployClankerToken(config, { walletClient, publicClient });
  return { tokenAddress: result.tokenAddress, txHash: result.txHash, rewardRecipients };
}
