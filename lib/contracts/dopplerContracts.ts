/**
 * Doppler Protocol Contract Addresses and ABIs on Base (Chain ID: 8453)
 *
 * Replaces clankerContracts.ts for the Doppler migration.
 * Fee distribution uses StreamableFeesLockerV2 (native Doppler).
 * Token→WETH conversion handled by Safe + Zodiac Roles Modifier bot.
 */

import {
  getAddresses,
  streamableFeesLockerAbi,
  derc20Abi,
} from "@whetstone-research/doppler-sdk/evm";

const BASE_ADDRESSES = getAddresses(8453);
const OPTIONAL_BASE_ADDRESSES = BASE_ADDRESSES as typeof BASE_ADDRESSES & {
  streamableFeesLockerV2?: string;
  v4DecayMulticurveInitializer?: string;
  decayMulticurveInitializer?: string;
};

// Doppler contract addresses on Base Mainnet
export const DOPPLER_CONTRACTS = {
  // Doppler core
  Airlock: BASE_ADDRESSES.airlock,
  TokenFactory: BASE_ADDRESSES.tokenFactory,
  DopplerHookMigrator: BASE_ADDRESSES.dopplerHookMigrator!,
  StreamableFeesLocker: BASE_ADDRESSES.streamableFeesLocker!,
  StreamableFeesLockerV2:
    OPTIONAL_BASE_ADDRESSES.streamableFeesLockerV2 ?? BASE_ADDRESSES.streamableFeesLocker!,
  MulticurveInitializer: BASE_ADDRESSES.v4MulticurveInitializer!,
  ScheduledMulticurveInitializer: BASE_ADDRESSES.v4ScheduledMulticurveInitializer!,
  DecayMulticurveInitializer:
    OPTIONAL_BASE_ADDRESSES.v4DecayMulticurveInitializer ??
    OPTIONAL_BASE_ADDRESSES.decayMulticurveInitializer,
  NoOpGovernanceFactory: BASE_ADDRESSES.noOpGovernanceFactory!,
  Bundler: BASE_ADDRESSES.bundler!,
  Quoter: BASE_ADDRESSES.uniswapV4Quoter,

  // Hook initializers
  DopplerHookInitializer: BASE_ADDRESSES.dopplerHookInitializer!,
  RehypeDopplerHookInitializer: BASE_ADDRESSES.rehypeDopplerHookInitializer!,

  // Uniswap infra
  PoolManager: BASE_ADDRESSES.poolManager,
  UniversalRouter: BASE_ADDRESSES.universalRouter,
  Permit2: BASE_ADDRESSES.permit2,
  StateView: "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71",

  // Common tokens
  WETH: BASE_ADDRESSES.weth,
  MINI: "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
  BURN_ADDRESS: "0x000000000000000000000000000000000000dEaD",
} as const;


// StreamableFeesLockerV2 ABI (from Doppler SDK)
// Key functions:
//   collectFees(PoolId poolId) — permissionless, harvests fees for all beneficiaries
//   updateBeneficiary(PoolId poolId, address newBeneficiary) — self-service, msg.sender only
export const STREAMABLE_FEES_LOCKER_ABI = streamableFeesLockerAbi;

// DERC20 token ABI (Doppler's ERC20 variant)
// Key functions: standard ERC20 + getTokenURI(), getPool(), vesting methods
export const DERC20_ABI = derc20Abi;

// Standard ERC20 ABI subset (kept for compatibility with holders/vault-info routes)
export const ERC20_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    name: "totalSupply",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

// Beneficiary info (replaces Clanker's RewardInfo)
export type BeneficiaryInfo = {
  address: string;
  shares: bigint; // WAD format (1e18 = 100%)
  sharePercent: number; // human-readable percentage
};

// Vesting info for DERC20 tokens (replaces Clanker's VaultInfo)
export type VestingInfo = {
  totalAmount: bigint;
  releasedAmount: bigint;
  vestingDuration: number; // seconds
  vestingStart: number; // unix timestamp
  availableToRelease: bigint;
};
