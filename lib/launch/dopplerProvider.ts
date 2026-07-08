/**
 * DopplerProvider — launches tokens on Base via the existing Doppler V4 SDK.
 *
 * This wraps `sdk/index.ts` (DopplerV4) so Base fits the same LaunchProvider
 * interface as Clanker. It maps the role-tagged normalized recipients onto
 * Doppler's model: the `platform` recipient is the treasury (receives WETH via
 * DirectBuyback), the rest become beneficiaries (creator/buyback/referrer).
 *
 * NOTE: the live Base create flow still runs through `useTokenDeployment`
 * (which also handles buyback-wallet provisioning + IPFS URI generation). This
 * provider is the typed entry the unified toggle will grow into. Verify Base
 * economic parity against the existing flow before switching the create UI to
 * use it.
 */
import { DopplerV4, type DeployConfig as DopplerDeployConfig } from "@/sdk";
import { base } from "viem/chains";
import type { LaunchProtocol } from "@/lib/chains/registry";
import type {
  LaunchProvider,
  LaunchClients,
  LaunchDeployResult,
  NormalizedLaunchConfig,
} from "./types";

const BASE_CHAIN_ID = base.id; // 8453

export class DopplerProvider implements LaunchProvider {
  readonly chainId = BASE_CHAIN_ID;
  readonly protocol: LaunchProtocol = "doppler";

  async deploy(
    config: NormalizedLaunchConfig,
    clients: LaunchClients,
  ): Promise<LaunchDeployResult> {
    const platform = config.rewardRecipients.find((r) => r.role === "platform");
    if (!platform) {
      throw new Error("Doppler launch requires a 'platform' recipient (treasury).");
    }

    // Doppler beneficiaries are everyone except the platform treasury and the
    // auto-added protocol cut. sharePercent is a percentage (bps / 100).
    const beneficiaries = config.rewardRecipients
      .filter((r) => r.role !== "platform" && r.role !== "protocol")
      .map((r) => ({ address: r.address, sharePercent: r.bps / 100 }));

    const deployConfig: DopplerDeployConfig = {
      name: config.name,
      symbol: config.symbol,
      tokenURI: config.tokenURI,
      treasuryAddress: platform.address,
      beneficiaries,
      metadata: config.metadata,
      ...(config.devBuyEth && config.devBuyEth > 0
        ? { devBuy: { ethAmount: config.devBuyEth } }
        : {}),
      ...(config.vesting
        ? {
            vesting: {
              percentage: config.vesting.percentage,
              lockupDays: config.vesting.lockupDays,
              vestingDays: config.vesting.vestingDays,
              recipient: config.vesting.recipient,
            },
          }
        : {}),
    };

    const doppler = new DopplerV4({
      publicClient: clients.publicClient,
      walletClient: clients.walletClient,
      chainId: BASE_CHAIN_ID,
    });
    const result = await doppler.deploy(deployConfig);

    return {
      tokenAddress: result.tokenAddress,
      txHash: result.transactionHash as `0x${string}`,
      chainId: BASE_CHAIN_ID,
      protocol: "doppler",
      poolId: result.poolId,
    };
  }
}
