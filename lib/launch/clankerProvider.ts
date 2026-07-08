/**
 * ClankerProvider — launches tokens on Arbitrum via Clanker v4.
 *
 * The economics here are exactly what was verified on Arbitrum mainnet:
 *   - WETH-paired pool, standard positions
 *   - 1% static fee (FEE_CONFIGS.StaticBasic)
 *   - every reward recipient set to token: "Paired" so the fee-conversion locker
 *     delivers ALL fees in WETH (the Clanker analog of Doppler DirectBuyback)
 *   - reward recipients keep 100% of the split (no Clanker cut on SDK deploys)
 *
 * See project memory `project_arbitrum_clanker_toggle` for the on-chain proofs.
 */
import { POOL_POSITIONS, FEE_CONFIGS, type ClankerTokenV4 } from "clanker-sdk";
import { Clanker } from "clanker-sdk/v4";
import { arbitrum } from "viem/chains";
import { getChainConfig, type LaunchProtocol } from "@/lib/chains/registry";
import type {
  LaunchProvider,
  LaunchClients,
  LaunchDeployResult,
  NormalizedLaunchConfig,
} from "./types";

const ARBITRUM_CHAIN_ID = arbitrum.id; // 42161
/** Clanker caps the vault (vesting) at 30% of supply. */
export const CLANKER_VAULT_MAX_PCT = 30;

/**
 * Clanker config with the fields buildClankerConfig always populates marked
 * present (they are optional-with-defaults in the raw zod input type).
 */
export type ClankerDeployConfig = Omit<ClankerTokenV4, "pool" | "rewards" | "fees"> & {
  pool: NonNullable<ClankerTokenV4["pool"]>;
  rewards: NonNullable<ClankerTokenV4["rewards"]>;
  fees: NonNullable<ClankerTokenV4["fees"]>;
};

/**
 * Pure mapping: NormalizedLaunchConfig -> Clanker v4 deploy config.
 * Heavily tested — this encodes the verified fee/pairing economics.
 */
export function buildClankerConfig(config: NormalizedLaunchConfig): ClankerDeployConfig {
  const sumBps = config.rewardRecipients.reduce((s, r) => s + r.bps, 0);
  if (sumBps !== 10000) {
    throw new Error(`Reward recipients must sum to 10000 bps (100%), got ${sumBps}`);
  }

  let vault: ClankerTokenV4["vault"] | undefined;
  if (config.vesting) {
    if (config.vesting.percentage > CLANKER_VAULT_MAX_PCT) {
      throw new Error(
        `Clanker vault percentage cannot exceed ${CLANKER_VAULT_MAX_PCT}%, got ${config.vesting.percentage}`,
      );
    }
    vault = {
      percentage: config.vesting.percentage,
      lockupDuration: config.vesting.lockupDays * 86400,
      vestingDuration: (config.vesting.vestingDays ?? 0) * 86400,
      recipient: config.vesting.recipient,
    };
  }

  const tokenConfig: ClankerDeployConfig = {
    name: config.name,
    symbol: config.symbol,
    image: config.tokenURI,
    chainId: ARBITRUM_CHAIN_ID,
    tokenAdmin: config.creatorAddress,
    metadata: {
      description: config.metadata?.description ?? "",
      socialMediaUrls: config.metadata?.socialMediaUrls ?? [],
      auditUrls: [],
    },
    context: { interface: "tokens.fun", platform: "Crystals", messageId: "", id: "" },
    pool: { pairedToken: "WETH", positions: POOL_POSITIONS.Standard },
    // StaticBasic is the SDK's own 1% preset; cast bridges Required<> vs NonNullable<>.
    fees: FEE_CONFIGS.StaticBasic as NonNullable<ClankerTokenV4["fees"]>,
    rewards: {
      recipients: config.rewardRecipients.map((r) => ({
        admin: r.address,
        recipient: r.address,
        bps: r.bps,
        token: "Paired" as const, // all fees delivered in WETH via the fee-conversion locker
      })),
    },
    vanity: false,
    ...(config.devBuyEth && config.devBuyEth > 0 ? { devBuy: { ethAmount: config.devBuyEth } } : {}),
    ...(vault ? { vault } : {}),
  };

  return tokenConfig;
}

export class ClankerProvider implements LaunchProvider {
  readonly chainId = ARBITRUM_CHAIN_ID;
  readonly protocol: LaunchProtocol = "clanker";

  async deploy(
    config: NormalizedLaunchConfig,
    clients: LaunchClients,
  ): Promise<LaunchDeployResult> {
    const tokenConfig = buildClankerConfig(config);
    const clanker = new Clanker({
      wallet: clients.walletClient,
      publicClient: clients.publicClient,
    });

    const res = await clanker.deploy(tokenConfig);
    // clanker.deploy() returns { txHash, waitForTransaction? } across versions.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = res as any;
    const txHash = r.txHash ?? r.transactionHash ?? r.hash;
    let tokenAddress = r.address ?? r.token;
    if (!tokenAddress && typeof r.waitForTransaction === "function") {
      tokenAddress = (await r.waitForTransaction())?.address;
    }

    const chainContracts = getChainConfig(ARBITRUM_CHAIN_ID);
    return {
      tokenAddress,
      txHash,
      chainId: ARBITRUM_CHAIN_ID,
      protocol: "clanker",
      // locker address is fixed per chain; recorded for the fee-claim UI.
      locker: undefined,
      // (poolId is read from the deploy receipt by save-deployment, which verifies on-chain)
      ...(chainContracts ? {} : {}),
    };
  }
}
