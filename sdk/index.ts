/**
 * Doppler V4 SDK
 *
 * Deploys tokens via Doppler Protocol on Base using:
 *   - Multicurve bonding curve (instant trading from swap #1)
 *   - RehypeDopplerHook (fees from day 1, no graduation needed)
 *   - DirectBuyback mode (treasury gets pure WETH automatically)
 *   - noOp migration (pool stays permanent)
 *
 * Fee architecture:
 *   Swap fees: 100% → treasury as WETH via DirectBuyback
 *   LP fees (per beneficiary, no referral): Creator 85%, Buyback 10%, Doppler 5%
 *   LP fees (with referral): Creator 80%, Buyback 10%, Referrer 5%, Doppler 5%
 */

import {
  type Hex,
  type Address,
  parseEther,
  formatEther,
  getAddress,
  isAddress,
} from "viem";
import { base } from "viem/chains";
import {
  DopplerSDK,
  type CreateMulticurveParams,
  type BeneficiaryData,
  type SaleConfig,
  type VestingConfig,
  type GovernanceOption,
  type SupportedChainId,
  getAddresses,
  getAirlockBeneficiary,
  streamableFeesLockerAbi,
  derc20Abi,
} from "@whetstone-research/doppler-sdk/evm";

// ============================================================================
// Re-export Doppler SDK types for consumers
// ============================================================================

export type { BeneficiaryData, SaleConfig };

export interface MulticurveCurve {
  tickLower: number;
  tickUpper: number;
  numPositions: number;
  shares: bigint;
}

// ============================================================================
// Contract Addresses (Base Mainnet)
// ============================================================================

const BASE_CHAIN_ID = 8453 as SupportedChainId;
const BASE_ADDRESSES = getAddresses(BASE_CHAIN_ID);

export const ADDRESSES = {
  airlock: BASE_ADDRESSES.airlock,
  tokenFactory: BASE_ADDRESSES.tokenFactory,
  quoter: BASE_ADDRESSES.uniswapV4Quoter,
  dopplerHookInitializer: BASE_ADDRESSES.dopplerHookInitializer!,
  rehypeDopplerHookInitializer: BASE_ADDRESSES.rehypeDopplerHookInitializer!,
  poolManager: BASE_ADDRESSES.poolManager,
  universalRouter: BASE_ADDRESSES.universalRouter,
  permit2: BASE_ADDRESSES.permit2,
  weth: BASE_ADDRESSES.weth,
  miniToken: "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07" as Address,
  burnAddress: "0x000000000000000000000000000000000000dEaD" as Address,
} as const;

// ============================================================================
// ABIs
// ============================================================================

export { streamableFeesLockerAbi as STREAMABLE_FEES_LOCKER_ABI };
export { derc20Abi as DERC20_ABI };

// ============================================================================
// Types
// ============================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PublicClient = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WalletClient = any;

export interface SocialMediaUrl {
  platform: string;
  url: string;
}

export interface TokenMetadata {
  description?: string;
  socialMediaUrls?: SocialMediaUrl[];
}

export interface Beneficiary {
  address: Address;
  sharePercent: number; // percentage of the beneficiary portion (43% of total)
}

export interface DevBuyConfig {
  ethAmount: number;
  recipient?: Address;
}

export interface DeployConfig {
  name: string;
  symbol: string;
  tokenURI: string;

  // Treasury address — receives 57% of fees as pure WETH via DirectBuyback
  treasuryAddress: Address;

  // Beneficiaries — receive 43% of fees (TOKEN + WETH), each claims independently
  // Shares here are % of the beneficiary portion, must sum to 100
  // Protocol owner (Doppler, 5%) is added automatically
  beneficiaries: Beneficiary[];

  // Optional
  metadata?: TokenMetadata;
  devBuy?: DevBuyConfig;
  yearlyMintRate?: bigint;
  curves?: MulticurveCurve[];
  sale?: Partial<SaleConfig>;

  // Vesting — lock a portion of supply for the creator/team
  vesting?: {
    percentage: number;       // % of total supply to vest (1-100)
    lockupDays: number;       // cliff duration in days
    vestingDays?: number;     // linear vesting duration in days (after cliff)
    recipient?: Address;      // single recipient (shorthand, ignored if recipients is set)
    recipients?: { address: Address; percentage: number }[]; // multiple recipients, percentages must sum to 100
  };

  // Advanced: override buyback/beneficiary split (default 50/50)
  buybackPercentWad?: bigint; // default: parseEther("0.50")
  beneficiaryPercentWad?: bigint; // default: parseEther("0.50")
}

export interface DeployResult {
  tokenAddress: Address;
  poolId: Hex;
  transactionHash: string;
  hookAddress: Address;
  protocolBeneficiary: Address; // Doppler protocol address (5% of beneficiary)
  treasuryAddress: Address; // buybackDst (pure WETH recipient)
}

export interface DopplerV4Config {
  publicClient: PublicClient;
  walletClient: WalletClient;
  chainId?: number;
}

// ============================================================================
// Default Configurations
// ============================================================================

const DEFAULT_TOTAL_SUPPLY = parseEther("100000000000"); // 100B
const DEFAULT_TOKENS_TO_SELL = parseEther("100000000000");

const DEFAULT_CURVES: MulticurveCurve[] = [
  { tickLower: -230_400, tickUpper: -214_000, numPositions: 5, shares: parseEther("0.10") },
  { tickLower: -214_000, tickUpper: -155_000, numPositions: 10, shares: parseEther("0.50") },
  { tickLower: -202_000, tickUpper: -155_000, numPositions: 5, shares: parseEther("0.15") },
  { tickLower: -155_000, tickUpper: -120_000, numPositions: 5, shares: parseEther("0.20") },
  { tickLower: -141_000, tickUpper: -120_000, numPositions: 3, shares: parseEther("0.05") },
];

const DEFAULT_POOL_FEE = 10000; // 1%
const DEFAULT_TICK_SPACING = 200;

// 100% swap fees to treasury as WETH via DirectBuyback
// LP fees are distributed per beneficiary shares separately
const DEFAULT_BUYBACK_WAD = parseEther("1");
const DEFAULT_BENEFICIARY_WAD = parseEther("0");

// Protocol minimum: 5% of beneficiary shares (= 2.15% of total fees)
const PROTOCOL_BENEFICIARY_SHARE_PCT = 5;

// ============================================================================
// DopplerV4 SDK Class
// ============================================================================

/**
 * @deprecated LEGACY — Doppler launch SDK wrapper. New tokens launch via Clanker
 * (lib/launch/*). Kept only to manage/collect fees for existing Doppler tokens
 * and as an unreachable deploy safety net. Do not use for new launches.
 */
export class DopplerV4 {
  private sdk: DopplerSDK;
  private publicClient: PublicClient;
  private walletClient: WalletClient;
  private chainId: SupportedChainId;

  constructor(config: DopplerV4Config) {
    this.publicClient = config.publicClient;
    this.walletClient = config.walletClient;
    this.chainId = (config.chainId ?? base.id) as SupportedChainId;

    this.sdk = new DopplerSDK({
      publicClient: this.publicClient,
      walletClient: this.walletClient,
      chainId: this.chainId,
    });
  }

  /**
   * Deploy a new token via Doppler Multicurve + RehypeDopplerHook.
   *
   * Fee flow (default, no referral):
   *   45% → treasuryAddress as pure WETH (DirectBuyback, auto on every swap)
   *   55% → beneficiaries in TOKEN + WETH (each claims independently)
   *     - 95% of beneficiary portion → user beneficiaries
   *     - 5% of beneficiary portion → Doppler protocol (2.75% of total)
   */
  async deploy(config: DeployConfig): Promise<DeployResult> {
    if (!config.name?.trim()) throw new Error("Token name is required");
    if (!config.symbol?.trim()) throw new Error("Token symbol is required");
    if (!config.tokenURI?.trim()) throw new Error("Token URI is required (IPFS)");
    if (!config.treasuryAddress) throw new Error("Treasury address is required");
    if (!config.beneficiaries?.length) throw new Error("At least one beneficiary is required");

    // Get Doppler protocol address
    const airlockBeneficiary = await getAirlockBeneficiary(this.publicClient);
    const protocolAddress = airlockBeneficiary.beneficiary.toLowerCase();

    // Check if Doppler is already included in beneficiaries
    const hasProtocol = config.beneficiaries.some(
      (b) => b.address.toLowerCase() === protocolAddress
    );

    let allBeneficiaries: Beneficiary[];
    if (hasProtocol) {
      // Doppler already included — use shares as-is
      allBeneficiaries = config.beneficiaries.map((b) => ({
        address: normalizeAddress(b.address),
        sharePercent: b.sharePercent,
      }));
    } else {
      // Doppler not included — add 5%, no scaling (user passes exact shares summing to 95%)
      allBeneficiaries = config.beneficiaries.map((b) => ({
        address: normalizeAddress(b.address),
        sharePercent: b.sharePercent,
      }));
      allBeneficiaries.push({
        address: airlockBeneficiary.beneficiary as Address,
        sharePercent: PROTOCOL_BENEFICIARY_SHARE_PCT,
      });
    }

    // Merge duplicate addresses (e.g. creator == platform wallet during testing)
    const mergedMap = new Map<string, Beneficiary>();
    for (const b of allBeneficiaries) {
      const key = b.address.toLowerCase();
      const existing = mergedMap.get(key);
      if (existing) {
        mergedMap.set(key, { address: existing.address, sharePercent: existing.sharePercent + b.sharePercent });
      } else {
        mergedMap.set(key, b);
      }
    }
    const mergedBeneficiaries = Array.from(mergedMap.values());

    // Validate shares sum to 100
    const totalPercent = mergedBeneficiaries.reduce((sum, b) => sum + b.sharePercent, 0);
    if (Math.abs(totalPercent - 100) > 1) {
      throw new Error(`Beneficiary shares must sum to 100%, got ${totalPercent}%`);
    }

    const dopplerBeneficiaries = this.toBeneficiaryData(mergedBeneficiaries);

    const userAddress = this.walletClient.account?.address;
    if (!userAddress) throw new Error("Wallet account not found");

    const addresses = getAddresses(this.chainId);
    const buybackWad = config.buybackPercentWad ?? DEFAULT_BUYBACK_WAD;
    const beneficiaryWad = config.beneficiaryPercentWad ?? DEFAULT_BENEFICIARY_WAD;

    // Build vesting config if specified
    let vestingConfig: VestingConfig | undefined;
    if (config.vesting) {
      if (config.vesting.percentage < 1 || config.vesting.percentage > 100) {
        throw new Error("Vesting percentage must be between 1 and 100");
      }
      if (config.vesting.lockupDays < 1 || config.vesting.lockupDays > 3650) {
        throw new Error("Lockup days must be between 1 and 3650 (10 years)");
      }
      if (config.vesting.vestingDays !== undefined && (config.vesting.vestingDays < 0 || config.vesting.vestingDays > 3650)) {
        throw new Error("Vesting days must be between 0 and 3650 (10 years)");
      }

      const totalSupply = config.sale?.initialSupply ?? DEFAULT_TOTAL_SUPPLY;
      const totalVestAmount = (totalSupply * BigInt(config.vesting.percentage)) / BigInt(100);
      const cliffSeconds = config.vesting.lockupDays * 24 * 60 * 60;
      const vestingSeconds = (config.vesting.vestingDays ?? 0) * 24 * 60 * 60;

      let recipients: Address[];
      let amounts: bigint[];

      if (config.vesting.recipients && config.vesting.recipients.length > 0) {
        const totalPct = config.vesting.recipients.reduce((s, r) => s + r.percentage, 0);
        if (Math.abs(totalPct - 100) > 1) {
          throw new Error(`Vesting recipient percentages must sum to 100%, got ${totalPct}%`);
        }
        recipients = config.vesting.recipients.map(r => normalizeAddress(r.address));
        let remaining = totalVestAmount;
        amounts = config.vesting.recipients.map((r, i) => {
          if (i === config.vesting!.recipients!.length - 1) return remaining;
          const amt = (totalVestAmount * BigInt(Math.floor(r.percentage * 100))) / BigInt(10000);
          remaining -= amt;
          return amt;
        });
      } else if (config.vesting.recipient) {
        recipients = [normalizeAddress(config.vesting.recipient)];
        amounts = [totalVestAmount];
      } else {
        throw new Error("Vesting requires at least one recipient");
      }

      vestingConfig = {
        duration: cliffSeconds + vestingSeconds,
        cliffDuration: cliffSeconds,
        recipients,
        amounts,
      };
    }

    const params: CreateMulticurveParams = {
      token: {
        name: config.name.trim(),
        symbol: config.symbol.trim().toUpperCase(),
        tokenURI: config.tokenURI,
        yearlyMintRate: config.yearlyMintRate ?? BigInt(0),
      },
      sale: {
        initialSupply: config.sale?.initialSupply ?? DEFAULT_TOTAL_SUPPLY,
        // Reduce tokens sold on bonding curve by vesting amount so there's supply available for vesting
        numTokensToSell: config.sale?.numTokensToSell
          ?? (vestingConfig
            ? DEFAULT_TOTAL_SUPPLY - (vestingConfig.amounts ?? []).reduce((s, a) => s + a, BigInt(0))
            : DEFAULT_TOKENS_TO_SELL),
        numeraire: config.sale?.numeraire ?? ADDRESSES.weth,
      },
      pool: {
        fee: DEFAULT_POOL_FEE,
        tickSpacing: DEFAULT_TICK_SPACING,
        curves: config.curves ?? DEFAULT_CURVES,
        beneficiaries: dopplerBeneficiaries,
      },
      initializer: {
        type: "rehype" as const,
        config: {
          hookAddress: addresses.rehypeDopplerHookInitializer!,
          buybackDestination: normalizeAddress(config.treasuryAddress),
          startFee: 10000,    // 1% fee
          endFee: 10000,      // no decay
          durationSeconds: 0,
          feeRoutingMode: "directBuyback" as const, // auto-transfer to treasury on every swap
          feeDistributionInfo: {
            // TOKEN fees: convert to WETH → treasury (buyback portion), rest to beneficiaries
            assetFeesToAssetBuybackWad: BigInt(0),
            assetFeesToNumeraireBuybackWad: buybackWad,
            assetFeesToBeneficiaryWad: beneficiaryWad,
            assetFeesToLpWad: BigInt(0),
            // WETH fees: send to treasury (buyback portion), rest to beneficiaries
            numeraireFeesToAssetBuybackWad: BigInt(0),
            numeraireFeesToNumeraireBuybackWad: buybackWad,
            numeraireFeesToBeneficiaryWad: beneficiaryWad,
            numeraireFeesToLpWad: BigInt(0),
          },
        },
      },
      vesting: vestingConfig,
      governance: { type: "noOp" } as GovernanceOption<typeof this.chainId>,
      migration: { type: "noOp" }, // no graduation, fees from swap #1
      userAddress,
    };

    const result = await this.sdk.factory.createMulticurve(params);

    return {
      tokenAddress: result.tokenAddress,
      poolId: result.poolId,
      transactionHash: result.transactionHash,
      hookAddress: addresses.dopplerHookInitializer!,
      protocolBeneficiary: airlockBeneficiary.beneficiary as Address,
      treasuryAddress: normalizeAddress(config.treasuryAddress),
    };
  }

  get dopplerSdk(): DopplerSDK {
    return this.sdk;
  }

  get quoter() {
    return this.sdk.quoter;
  }

  private toBeneficiaryData(beneficiaries: Beneficiary[]): BeneficiaryData[] {
    const WAD = BigInt("1000000000000000000");

    // Convert percents to WAD shares. The SDK sorts beneficiaries internally —
    // we just need shares to sum to exactly WAD.
    let remaining = WAD;
    const data: BeneficiaryData[] = beneficiaries.map((b, i) => {
      if (i === beneficiaries.length - 1) {
        return { beneficiary: b.address, shares: remaining };
      }
      const shares = (WAD * BigInt(Math.floor(b.sharePercent * 1000))) / BigInt(100000);
      remaining -= shares;
      return { beneficiary: b.address, shares };
    });

    return data;
  }
}

// ============================================================================
// Utility Functions
// ============================================================================

function normalizeAddress(addr: string): Address {
  if (!isAddress(addr, { strict: false })) {
    throw new Error(`Invalid address: ${addr}`);
  }
  return getAddress(addr) as Address;
}

export function formatTokenAmount(amount: bigint): string {
  return formatEther(amount);
}

export function parseTokenAmount(amount: string): bigint {
  return parseEther(amount);
}

export function buildSocialMediaUrls(options: {
  website?: string;
  twitter?: string;
  telegram?: string;
  farcaster?: string;
  discord?: string;
}): SocialMediaUrl[] {
  const urls: SocialMediaUrl[] = [];
  if (options.website) urls.push({ platform: "website", url: options.website });
  if (options.twitter) urls.push({ platform: "twitter", url: options.twitter });
  if (options.telegram) urls.push({ platform: "telegram", url: options.telegram });
  if (options.farcaster) urls.push({ platform: "farcaster", url: options.farcaster });
  if (options.discord) urls.push({ platform: "discord", url: options.discord });
  return urls;
}

export default DopplerV4;
