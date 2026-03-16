/**
 * Clanker V4 SDK
 * 
 * A TypeScript SDK for deploying and managing tokens via the Clanker V4 contracts.
 * Provides the same interface as the original clanker-sdk for easy migration.
 * 
 * @example
 * ```typescript
 * import { ClankerV4 } from "./sdk";
 * import { createWalletClient, createPublicClient, http } from "viem";
 * import { privateKeyToAccount } from "viem/accounts";
 * import { base } from "viem/chains";
 * 
 * const account = privateKeyToAccount(PRIVATE_KEY);
 * const publicClient = createPublicClient({ chain: base, transport: http() });
 * const walletClient = createWalletClient({ account, chain: base, transport: http() });
 * 
 * const clanker = new ClankerV4({ publicClient, wallet: walletClient });
 * 
 * const { txHash, waitForTransaction } = await clanker.deploy({
 *   name: "My Token",
 *   symbol: "MTK",
 *   tokenAdmin: "0x...",
 *   image: "https://example.com/image.png",
 *   // ... other options
 * });
 * 
 * const { address } = await waitForTransaction();
 * console.log("Token deployed at:", address);
 * ```
 */

import {
  type Hex,
  type Address,
  type Chain,
  type Transport,
  type Account,
  encodeAbiParameters,
  parseAbiParameters,
  keccak256,
  toHex,
  decodeEventLog,
  formatEther,
  parseEther,
  getAddress,
  isAddress,
} from "viem";
import { base } from "viem/chains";

// Use generic client types to support any chain configuration
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PublicClient = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WalletClient = any;

// ============================================================================
// Contract Addresses (Base Mainnet)
// ============================================================================

export const ADDRESSES = {
  // Core
  factory: "0x1525fE6d64235e2E27396748eccDF9BA4b0512aB" as Address,
  feeLocker: "0x737Ab4Af4f4d2FC4a52D1399f70a33E390499f8E" as Address,
  
  // Hooks
  hookStaticFee: "0x73E74c090446ad7c9745EBa3c26F3E1a9680E8CC" as Address,
  hookDynamicFee: "0xab29E4cb49980a6aC152515bb69470e0dEDC68cC" as Address,
  hookStaticFeeV2: "0x1f6C7744a0B0393db8E96D3aaA023146828028cC" as Address,
  hookDynamicFeeV2: "0x7deBE6943ACEFE85c4EE81Aadd736466e07528cC" as Address,
  
  // Lockers
  lpLockerMultiple: "0x3Fa6e767B48e0f24aF3753F432669C1ac2bd7437" as Address,
  lpLockerFeeConversion: "0x9e922A1Fd4Bcf296D96e891DA6714A0286a316f9" as Address,
  
  // MEV Modules
  mevBlockDelay: "0x95a533Ff8D88885D845380830133f7d83441994d" as Address,
  mevTimeDelay: "0x72D44705AcAD6E449d55A00b0653948CCD0d721B" as Address,
  sniperAuctionV0: "0x5652A06e8733a7f9DEDb1398E0C3E972a8f01030" as Address,
  sniperAuctionV2: "0x65186f1c2a6AddE9f8BeC91D89D54DBfeD4Ba7a4" as Address,
  
  // Extensions
  vault: "0xAc94FBBd8FE7Ca4ce453d8B589aC4f2A367c6105" as Address,
  airdrop: "0xe6B17FC6F534b4c1808e82241f94c7d85a02ea9a" as Address,
  airdropV2: "0xe98087772a6285EE82e2156c98FCc24a40f0f344" as Address,
  devBuy: "0xb189aF8AC989107c2F7B72aAC0C8F6a1F0f25F05" as Address,
  
  // External
  poolManager: "0x498581fF718922c3f8e6A244956aF099B2652b2b" as Address,
  weth: "0x4200000000000000000000000000000000000006" as Address,
  universalRouter: "0x6fF5693b99212Da76ad316178A184AB56D299b43" as Address,
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3" as Address,
} as const;

// ============================================================================
// ABIs
// ============================================================================

export const CLANKER_ABI = [
  {
    name: "deployToken",
    type: "function",
    stateMutability: "payable",
    inputs: [
      {
        name: "deploymentConfig",
        type: "tuple",
        components: [
          {
            name: "tokenConfig",
            type: "tuple",
            components: [
              { name: "tokenAdmin", type: "address" },
              { name: "name", type: "string" },
              { name: "symbol", type: "string" },
              { name: "salt", type: "bytes32" },
              { name: "image", type: "string" },
              { name: "metadata", type: "string" },
              { name: "context", type: "string" },
              { name: "originatingChainId", type: "uint256" },
            ],
          },
          {
            name: "poolConfig",
            type: "tuple",
            components: [
              { name: "hook", type: "address" },
              { name: "pairedToken", type: "address" },
              { name: "tickIfToken0IsClanker", type: "int24" },
              { name: "tickSpacing", type: "int24" },
              { name: "poolData", type: "bytes" },
            ],
          },
          {
            name: "lockerConfig",
            type: "tuple",
            components: [
              { name: "locker", type: "address" },
              { name: "rewardAdmins", type: "address[]" },
              { name: "rewardRecipients", type: "address[]" },
              { name: "rewardBps", type: "uint16[]" },
              { name: "tickLower", type: "int24[]" },
              { name: "tickUpper", type: "int24[]" },
              { name: "positionBps", type: "uint16[]" },
              { name: "lockerData", type: "bytes" },
            ],
          },
          {
            name: "mevModuleConfig",
            type: "tuple",
            components: [
              { name: "mevModule", type: "address" },
              { name: "mevModuleData", type: "bytes" },
            ],
          },
          {
            name: "extensionConfigs",
            type: "tuple[]",
            components: [
              { name: "extension", type: "address" },
              { name: "msgValue", type: "uint256" },
              { name: "extensionBps", type: "uint16" },
              { name: "extensionData", type: "bytes" },
            ],
          },
        ],
      },
    ],
    outputs: [{ name: "tokenAddress", type: "address" }],
  },
  {
    name: "tokenDeploymentInfo",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          { name: "hook", type: "address" },
          { name: "locker", type: "address" },
          { name: "extensions", type: "address[]" },
        ],
      },
    ],
  },
  {
    name: "deprecated",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
] as const;

export const TOKEN_CREATED_EVENT = {
  type: "event",
  name: "TokenCreated",
  inputs: [
    { name: "msgSender", type: "address", indexed: false },
    { name: "tokenAddress", type: "address", indexed: true },
    { name: "tokenAdmin", type: "address", indexed: true },
    { name: "tokenImage", type: "string", indexed: false },
    { name: "tokenName", type: "string", indexed: false },
    { name: "tokenSymbol", type: "string", indexed: false },
    { name: "tokenMetadata", type: "string", indexed: false },
    { name: "tokenContext", type: "string", indexed: false },
    { name: "startingTick", type: "int24", indexed: false },
    { name: "poolHook", type: "address", indexed: false },
    { name: "poolId", type: "bytes32", indexed: false },
    { name: "pairedToken", type: "address", indexed: false },
    { name: "locker", type: "address", indexed: false },
    { name: "mevModule", type: "address", indexed: false },
    { name: "extensionsSupply", type: "uint256", indexed: false },
    { name: "extensions", type: "address[]", indexed: false },
  ],
} as const;

export const CLANKER_TOKEN_ABI = [
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
  {
    name: "totalSupply",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "admin",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    name: "originalAdmin",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    name: "imageUrl",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "metadata",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "context",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "isVerified",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
  {
    name: "allData",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "originalAdmin", type: "address" },
      { name: "admin", type: "address" },
      { name: "image", type: "string" },
      { name: "metadata", type: "string" },
      { name: "context", type: "string" },
    ],
  },
  {
    name: "updateImage",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "image_", type: "string" }],
    outputs: [],
  },
  {
    name: "updateMetadata",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "metadata_", type: "string" }],
    outputs: [],
  },
  {
    name: "updateAdmin",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "admin_", type: "address" }],
    outputs: [],
  },
  {
    name: "verify",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
] as const;

export const FEE_LOCKER_ABI = [
  {
    name: "balances",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "availableFees",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "claim",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "owner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [],
  },
] as const;

export const VAULT_ABI = [
  {
    name: "allocation",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          { name: "amountTotal", type: "uint256" },
          { name: "amountClaimed", type: "uint256" },
          { name: "lockupEndTime", type: "uint256" },
          { name: "vestingEndTime", type: "uint256" },
          { name: "admin", type: "address" },
        ],
      },
    ],
  },
  {
    name: "amountAvailableToClaim",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "claim",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
  },
] as const;

// ============================================================================
// Types
// ============================================================================

export type FeeType = "static" | "dynamic";
export type MevProtection = "none" | "blockDelay" | "timeDelay" | "sniperAuctionV0" | "sniperAuctionV2";

// Sniper auction config for sniperAuctionV2 (descending fees)
export interface SniperAuctionConfig {
  startingFee: number;    // Starting LP fee in Uniswap BPS (666777 = ~66.7%, 80% applied)
  endingFee: number;      // Ending LP fee in Uniswap BPS (50000 = 5%)
  secondsToDecay: number; // Duration to decay from start to end (max 120 seconds)
}

// Default sniper auction config matching Clanker's recommendation
export const DEFAULT_SNIPER_AUCTION_CONFIG: SniperAuctionConfig = {
  startingFee: 800000,    // 80% max MEV LP fee (must not exceed hook's MAX_MEV_LP_FEE)
  endingFee: 50000,       // 5% ending fee
  secondsToDecay: 15,     // 15 seconds decay (like MINI token)
};

export interface SocialMediaUrl {
  platform: string;
  url: string;
}

export interface TokenMetadata {
  description?: string;
  socialMediaUrls?: SocialMediaUrl[];
}

export interface StaticFeeConfig {
  type: "static";
  clankerFee: number; // basis points (100 = 1%), max 100000 (10%)
  pairedFee: number;  // basis points, max 100000 (10%)
}

export interface DynamicFeeConfig {
  type: "dynamic";
  baseFee: number;      // minimum fee - MUST be >= 2500 (0.25%)
  maxFee: number;       // maximum fee (basis points), max 100000 (10%)
  referenceTickFilterPeriod: number; // seconds
  resetPeriod: number;  // seconds
  resetTickFilter: number;
  feeControlNumerator: number;
  decayFilterBps: number; // max 30000
}

export type FeeConfig = StaticFeeConfig | DynamicFeeConfig;

export interface PoolPosition {
  tickLower: number;
  tickUpper: number;
  positionBps: number; // basis points, must sum to 10000
}

export interface PoolConfig {
  pairedToken?: Address; // defaults to WETH
  tickIfToken0IsClanker: number;
  positions: PoolPosition[];
}

export interface RewardRecipient {
  recipient: Address;
  admin: Address;
  bps: number; // basis points, must sum to 10000
  token?: "Both" | "Clanker" | "Paired"; // not used in contract, kept for SDK compatibility
  feeIn?: "Both" | "Clanker" | "Paired"; // Fee payout preference (defaults to "Paired" for WETH-only fees)
}

// Fee payout preference enum (matches contract FeeIn enum)
export enum FeeIn {
  Both = 0,    // Receive both tokens
  Paired = 1,  // Receive paired token only (e.g., WETH)
  Clanker = 2, // Receive clanker token only
}

// Locker type selection
export type LockerType = "multiple" | "feeConversion";

export interface VaultConfig {
  percentage: number;      // 1-100
  lockupDays: number;      // minimum 7
  vestingDays?: number;    // optional, defaults to 0
}

export interface DevBuyConfig {
  ethAmount: number;       // ETH amount to spend
  recipient?: Address;     // defaults to tokenAdmin
}

export interface ContextConfig {
  interface?: string;
  platform?: string;
  id?: string;
}

export interface DeployConfig {
  // Required
  name: string;
  symbol: string;
  tokenAdmin: Address;
  
  // Optional metadata
  image?: string;
  metadata?: TokenMetadata;
  
  // Fee configuration (defaults to dynamic)
  fees?: FeeConfig;
  
  // Pool configuration
  pool?: PoolConfig;
  
  // Rewards split
  rewards?: {
    recipients: RewardRecipient[];
  };
  
  // Locker type (defaults to "feeConversion" for WETH-only fees, use "multiple" for both tokens)
  locker?: LockerType;
  
  // Vault configuration
  vault?: VaultConfig;
  
  // Dev buy configuration
  devBuy?: DevBuyConfig;
  
  // MEV protection (defaults to sniperAuctionV2)
  mevProtection?: MevProtection;
  
  // Sniper auction config (only used with sniperAuctionV2)
  sniperAuction?: SniperAuctionConfig;
  
  // Context for tracking
  context?: ContextConfig;
}

export interface DeployResult {
  txHash: Hex;
  error?: string;
  waitForTransaction: () => Promise<{
    address: Address;
    blockNumber: bigint;
    poolId: Hex;
    poolHook: Address;
    locker: Address;
    mevModule: Address;
    pairedToken: Address;
    extensionsSupply: bigint;
    extensions: Address[];
  }>;
}

export interface TokenInfo {
  address: Address;
  name: string;
  symbol: string;
  admin: Address;
  originalAdmin: Address;
  image: string;
  metadata: string;
  context: string;
  isVerified: boolean;
  totalSupply: bigint;
  decimals: number;
  deploymentInfo?: {
    hook: Address;
    locker: Address;
    extensions: Address[];
  };
}

export interface TokenCreatedEvent {
  blockNumber: bigint;
  txHash: Hex;
  tokenAddress: Address;
  tokenAdmin: Address;
  tokenName: string;
  tokenSymbol: string;
  tokenImage: string;
  tokenMetadata: string;
  tokenContext: string;
  pairedToken: Address;
  locker: Address;
  hook: Address;
  mevModule: Address;
  extensionsSupply: bigint;
  extensions: Address[];
}

export interface ClankerV4Config {
  publicClient: PublicClient;
  wallet: WalletClient;
  addresses?: Partial<typeof ADDRESSES>;
  chainId?: number;
}

// ============================================================================
// Default Configurations
// ============================================================================

// Liquidity staircase matching Clanker's official SDK "Project" positions
// From: https://github.com/clanker-devco/clanker-sdk/blob/main/src/constants.ts
// Starting tick: -230400 (~$27K market cap)
const DEFAULT_POSITIONS: PoolPosition[] = [
  {
    tickLower: -230_400, // ~$27K market cap (starting tick)
    tickUpper: -214_000, // ~$130K market cap
    positionBps: 1000, // 10% - initial trading range
  },
  {
    tickLower: -214_000, // ~$130K market cap
    tickUpper: -155_000, // ~$50M market cap
    positionBps: 5000, // 50% - early pump range (main liquidity)
  },
  {
    tickLower: -202_000, // ~$450K market cap
    tickUpper: -155_000, // ~$50M market cap
    positionBps: 1500, // 15% - mid pump range
  },
  {
    tickLower: -155_000, // ~$50M market cap
    tickUpper: -120_000, // ~$1.5B market cap
    positionBps: 2000, // 20% - significant appreciation
  },
  {
    tickLower: -141_000, // ~$200M market cap
    tickUpper: -120_000, // ~$1.5B market cap
    positionBps: 500, // 5% - moon territory
  },
];

// Clanker recommended dynamic fee config for 10 ETH market cap tokens
// See: https://clanker.gitbook.io/clanker-documentation/references/core-contracts/v4/clankerhook/clankerhookdynamicfee
const DEFAULT_DYNAMIC_FEE: DynamicFeeConfig = {
  type: "dynamic",
  baseFee: 10000,     // 1% minimum (matching MINI token)
  maxFee: 30000,      // 3% maximum (matching MINI token)
  referenceTickFilterPeriod: 30,    // 30 seconds (Clanker recommended)
  resetPeriod: 120,                 // 2 minutes (Clanker recommended)
  resetTickFilter: 200,             // 2% price movement (Clanker recommended)
  feeControlNumerator: 500000000,   // 500M - Clanker recommended
  decayFilterBps: 7500,             // 75% decay (Clanker recommended)
};

const DEFAULT_STATIC_FEE: StaticFeeConfig = {
  type: "static",
  clankerFee: 10000,  // 1%
  pairedFee: 10000,   // 1%
};

// ============================================================================
// ClankerV4 SDK Class
// ============================================================================

export class ClankerV4 {
  private publicClient: PublicClient;
  private wallet: WalletClient;
  private addresses: typeof ADDRESSES;
  private chainId: number;
  
  constructor(config: ClankerV4Config) {
    this.publicClient = config.publicClient;
    this.wallet = config.wallet;
    this.addresses = { ...ADDRESSES, ...config.addresses };
    this.chainId = config.chainId ?? base.id;
  }
  
  /**
   * Deploy a new token with the given configuration.
   * Mirrors the original Clanker SDK interface.
   */
  async deploy(config: DeployConfig): Promise<DeployResult> {
    try {
      // Validate required fields
      if (!config.name?.trim()) throw new Error("Token name is required");
      if (!config.symbol?.trim()) throw new Error("Token symbol is required");
      if (!config.tokenAdmin) throw new Error("Token admin is required");
      
      // Normalize addresses (converts to checksummed format)
      const normalizedConfig = this.normalizeAddresses(config);
      
      // Build deployment config
      const deploymentConfig = this.buildDeploymentConfig(normalizedConfig);
      
      // Calculate total ETH needed (for dev buy)
      const totalEth = this.calculateTotalEth(config);
      
      // Get account
      const account = this.wallet.account;
      if (!account) throw new Error("Wallet account not found");
      
      // Send transaction
      const txHash = await this.wallet.writeContract({
        address: this.addresses.factory,
        abi: CLANKER_ABI,
        functionName: "deployToken",
        args: [deploymentConfig],
        value: totalEth,
        account,
        chain: this.wallet.chain,
      });
      
      return {
        txHash,
        waitForTransaction: async () => {
          const receipt = await this.publicClient.waitForTransactionReceipt({
            hash: txHash,
          });
          
          // Find TokenCreated event
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const tokenCreatedLog = receipt.logs.find((log: any) => {
            try {
              if (!log.topics || log.topics.length === 0) return false;
              const decoded = decodeEventLog({
                abi: [TOKEN_CREATED_EVENT],
                data: log.data,
                topics: log.topics as [Hex, ...Hex[]],
              });
              return decoded.eventName === "TokenCreated";
            } catch {
              return false;
            }
          });
          
          if (!tokenCreatedLog) {
            throw new Error("TokenCreated event not found in transaction receipt");
          }
          
          const decoded = decodeEventLog({
            abi: [TOKEN_CREATED_EVENT],
            data: tokenCreatedLog.data,
            topics: tokenCreatedLog.topics,
          });
          
          const args = decoded.args as any;
          return {
            address: args.tokenAddress as Address,
            blockNumber: receipt.blockNumber,
            poolId: args.poolId as Hex,
            poolHook: args.poolHook as Address,
            locker: args.locker as Address,
            mevModule: args.mevModule as Address,
            pairedToken: args.pairedToken as Address,
            extensionsSupply: args.extensionsSupply as bigint,
            extensions: args.extensions as Address[],
          };
        },
      };
    } catch (error) {
      return {
        txHash: "0x" as Hex,
        error: error instanceof Error ? error.message : String(error),
        waitForTransaction: async () => {
          throw error;
        },
      };
    }
  }
  
  /**
   * List all tokens deployed via the factory.
   * Automatically handles pagination for large block ranges.
   */
  async listTokens(options?: {
    fromBlock?: bigint;
    toBlock?: bigint;
    batchSize?: bigint; // defaults to 10000 blocks per batch
  }): Promise<TokenCreatedEvent[]> {
    const fromBlock = options?.fromBlock ?? BigInt(41524109); // Factory deploy block
    const toBlock = options?.toBlock ?? await this.publicClient.getBlockNumber();
    const batchSize = options?.batchSize ?? BigInt(10000);
    
    const allLogs: TokenCreatedEvent[] = [];
    
    // Query in batches to handle RPC rate limits
    for (let start = fromBlock; start <= toBlock; start += batchSize) {
      const end = start + batchSize - BigInt(1) > toBlock ? toBlock : start + batchSize - BigInt(1);
      
      try {
        const logs = await this.publicClient.getLogs({
          address: this.addresses.factory,
          event: TOKEN_CREATED_EVENT,
          fromBlock: start,
          toBlock: end,
        });
        
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapped = logs.map((log: any) => ({
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          tokenAddress: log.args.tokenAddress!,
          tokenAdmin: log.args.tokenAdmin!,
          tokenName: log.args.tokenName!,
          tokenSymbol: log.args.tokenSymbol!,
          tokenImage: log.args.tokenImage!,
          tokenMetadata: log.args.tokenMetadata!,
          tokenContext: log.args.tokenContext!,
          pairedToken: log.args.pairedToken!,
          locker: log.args.locker!,
          hook: log.args.poolHook!,
          mevModule: log.args.mevModule!,
          extensionsSupply: log.args.extensionsSupply!,
          extensions: [...log.args.extensions!],
        }));
        
        allLogs.push(...mapped);
      } catch (error: unknown) {
        // If batch is too large, try smaller batches
        const errorMessage = error instanceof Error ? error.message : String(error);
        if (errorMessage.includes("block range") || errorMessage.includes("eth_getLogs")) {
          // Recursively query with smaller batch
          const smallerLogs = await this.listTokens({
            fromBlock: start,
            toBlock: end,
            batchSize: batchSize / BigInt(10) > BigInt(0) ? batchSize / BigInt(10) : BigInt(1),
          });
          allLogs.push(...smallerLogs);
        } else {
          throw error;
        }
      }
    }
    
    return allLogs;
  }
  
  /**
   * Get detailed information about a specific token.
   */
  async getTokenDetails(tokenAddress: Address): Promise<TokenInfo> {
    // Get token data in parallel
    const [
      name,
      symbol,
      decimals,
      totalSupply,
      allData,
      isVerified,
      deploymentInfo,
    ] = await Promise.all([
      this.publicClient.readContract({
        address: tokenAddress,
        abi: CLANKER_TOKEN_ABI,
        functionName: "name",
      }),
      this.publicClient.readContract({
        address: tokenAddress,
        abi: CLANKER_TOKEN_ABI,
        functionName: "symbol",
      }),
      this.publicClient.readContract({
        address: tokenAddress,
        abi: CLANKER_TOKEN_ABI,
        functionName: "decimals",
      }),
      this.publicClient.readContract({
        address: tokenAddress,
        abi: CLANKER_TOKEN_ABI,
        functionName: "totalSupply",
      }),
      this.publicClient.readContract({
        address: tokenAddress,
        abi: CLANKER_TOKEN_ABI,
        functionName: "allData",
      }),
      this.publicClient.readContract({
        address: tokenAddress,
        abi: CLANKER_TOKEN_ABI,
        functionName: "isVerified",
      }),
      this.publicClient.readContract({
        address: this.addresses.factory,
        abi: CLANKER_ABI,
        functionName: "tokenDeploymentInfo",
        args: [tokenAddress],
      }).catch(() => null),
    ]);
    
    return {
      address: tokenAddress,
      name,
      symbol,
      decimals,
      totalSupply,
      originalAdmin: allData[0],
      admin: allData[1],
      image: allData[2],
      metadata: allData[3],
      context: allData[4],
      isVerified,
      deploymentInfo: deploymentInfo ? {
        hook: deploymentInfo.hook,
        locker: deploymentInfo.locker,
        extensions: [...deploymentInfo.extensions],
      } : undefined,
    };
  }
  
  /**
   * Get fee balance for a specific owner and token.
   */
  async getFeeBalance(owner: Address, token: Address): Promise<bigint> {
    return this.publicClient.readContract({
      address: this.addresses.feeLocker,
      abi: FEE_LOCKER_ABI,
      functionName: "availableFees",
      args: [owner, token],
    });
  }
  
  /**
   * Claim accumulated fees.
   */
  async claimFees(owner: Address, token: Address): Promise<Hex> {
    const account = this.wallet.account;
    if (!account) throw new Error("Wallet account not found");
    
    return this.wallet.writeContract({
      address: this.addresses.feeLocker,
      abi: FEE_LOCKER_ABI,
      functionName: "claim",
      args: [owner, token],
      account,
      chain: this.wallet.chain,
    });
  }
  
  /**
   * Get vault allocation for a token.
   */
  async getVaultAllocation(tokenAddress: Address) {
    return this.publicClient.readContract({
      address: this.addresses.vault,
      abi: VAULT_ABI,
      functionName: "allocation",
      args: [tokenAddress],
    });
  }
  
  /**
   * Get available vault claim amount.
   */
  async getVaultClaimableAmount(tokenAddress: Address): Promise<bigint> {
    return this.publicClient.readContract({
      address: this.addresses.vault,
      abi: VAULT_ABI,
      functionName: "amountAvailableToClaim",
      args: [tokenAddress],
    });
  }
  
  /**
   * Claim vested tokens from vault.
   */
  async claimVault(tokenAddress: Address): Promise<Hex> {
    const account = this.wallet.account;
    if (!account) throw new Error("Wallet account not found");
    
    return this.wallet.writeContract({
      address: this.addresses.vault,
      abi: VAULT_ABI,
      functionName: "claim",
      args: [tokenAddress],
      account,
      chain: this.wallet.chain,
    });
  }
  
  /**
   * Update token image (must be called by token admin).
   */
  async updateTokenImage(tokenAddress: Address, imageUrl: string): Promise<Hex> {
    const account = this.wallet.account;
    if (!account) throw new Error("Wallet account not found");
    
    return this.wallet.writeContract({
      address: tokenAddress,
      abi: CLANKER_TOKEN_ABI,
      functionName: "updateImage",
      args: [imageUrl],
      account,
      chain: this.wallet.chain,
    });
  }
  
  /**
   * Update token metadata (must be called by token admin).
   */
  async updateTokenMetadata(tokenAddress: Address, metadata: string): Promise<Hex> {
    const account = this.wallet.account;
    if (!account) throw new Error("Wallet account not found");
    
    return this.wallet.writeContract({
      address: tokenAddress,
      abi: CLANKER_TOKEN_ABI,
      functionName: "updateMetadata",
      args: [metadata],
      account,
      chain: this.wallet.chain,
    });
  }
  
  /**
   * Transfer token admin (must be called by current admin).
   */
  async transferTokenAdmin(tokenAddress: Address, newAdmin: Address): Promise<Hex> {
    const account = this.wallet.account;
    if (!account) throw new Error("Wallet account not found");
    
    return this.wallet.writeContract({
      address: tokenAddress,
      abi: CLANKER_TOKEN_ABI,
      functionName: "updateAdmin",
      args: [newAdmin],
      account,
      chain: this.wallet.chain,
    });
  }
  
  /**
   * Verify token (must be called by original admin, one-time only).
   */
  async verifyToken(tokenAddress: Address): Promise<Hex> {
    const account = this.wallet.account;
    if (!account) throw new Error("Wallet account not found");
    
    return this.wallet.writeContract({
      address: tokenAddress,
      abi: CLANKER_TOKEN_ABI,
      functionName: "verify",
      args: [],
      account,
      chain: this.wallet.chain,
    });
  }
  
  /**
   * Check if factory is operational.
   */
  async isFactoryEnabled(): Promise<boolean> {
    const deprecated = await this.publicClient.readContract({
      address: this.addresses.factory,
      abi: CLANKER_ABI,
      functionName: "deprecated",
    });
    return !deprecated;
  }
  
  // ============================================================================
  // Private Helper Methods
  // ============================================================================
  
  /**
   * Normalize all addresses in config to checksummed format.
   * This allows users to pass addresses in any case format.
   */
  private normalizeAddresses(config: DeployConfig): DeployConfig {
    const normalizeAddr = (addr: string | undefined): Address | undefined => {
      if (!addr) return undefined;
      if (!isAddress(addr, { strict: false })) {
        throw new Error(`Invalid address: ${addr}`);
      }
      return getAddress(addr) as Address;
    };
    
    return {
      ...config,
      tokenAdmin: normalizeAddr(config.tokenAdmin) as Address,
      pool: config.pool ? {
        ...config.pool,
        pairedToken: config.pool.pairedToken 
          ? normalizeAddr(config.pool.pairedToken) as Address 
          : undefined,
      } : undefined,
      rewards: config.rewards ? {
        recipients: config.rewards.recipients.map((r) => ({
          ...r,
          recipient: normalizeAddr(r.recipient) as Address,
          admin: normalizeAddr(r.admin) as Address,
        })),
      } : undefined,
      devBuy: config.devBuy ? {
        ...config.devBuy,
        recipient: config.devBuy.recipient 
          ? normalizeAddr(config.devBuy.recipient) as Address 
          : undefined,
      } : undefined,
    };
  }
  
  private buildDeploymentConfig(config: DeployConfig) {
    // Token config
    const tokenConfig = {
      tokenAdmin: config.tokenAdmin,
      name: config.name.trim(),
      symbol: config.symbol.trim().toUpperCase(),
      salt: this.generateSalt(),
      image: config.image || "",
      metadata: this.buildMetadataJson(config.metadata),
      context: this.buildContextString(config.context),
      originatingChainId: BigInt(this.chainId),
    };
    
    // Determine fee type and hook
    const feeConfig = config.fees || DEFAULT_DYNAMIC_FEE;
    const hook = feeConfig.type === "dynamic" 
      ? this.addresses.hookDynamicFeeV2 
      : this.addresses.hookStaticFeeV2;
    
    // Pool config
    const poolConfig = {
      hook,
      pairedToken: config.pool?.pairedToken || this.addresses.weth,
      tickIfToken0IsClanker: config.pool?.tickIfToken0IsClanker ?? -230_400, // Clanker SDK default: ~$27K market cap
      tickSpacing: 200,
      poolData: this.encodePoolData(feeConfig),
    };
    
    // Build rewards config
    const rewards = config.rewards?.recipients || [
      {
        recipient: config.tokenAdmin,
        admin: config.tokenAdmin,
        bps: 10_000,
      },
    ];
    
    // Validate rewards sum to 10000
    const totalBps = rewards.reduce((sum, r) => sum + r.bps, 0);
    if (totalBps !== 10_000) {
      throw new Error(`Reward BPS must sum to 10000, got ${totalBps}`);
    }
    
    // Pool positions
    const positions = config.pool?.positions || DEFAULT_POSITIONS;
    const positionBpsSum = positions.reduce((sum, p) => sum + p.positionBps, 0);
    if (positionBpsSum !== 10_000) {
      throw new Error(`Position BPS must sum to 10000, got ${positionBpsSum}`);
    }
    
    // Locker config - default to feeConversion for WETH-only fees
    const useFeeConversion = config.locker !== "multiple";
    const lockerAddress = useFeeConversion 
      ? this.addresses.lpLockerFeeConversion 
      : this.addresses.lpLockerMultiple;
    
    // Build lockerData for fee conversion locker
    let lockerData: Hex = "0x";
    if (useFeeConversion) {
      // Encode fee preferences: FeeIn enum (0=Both, 1=Paired/WETH, 2=Clanker)
      // Default to Paired (WETH-only) for all recipients
      const feePreferences = rewards.map((r) => {
        switch (r.feeIn) {
          case "Both": return FeeIn.Both;
          case "Clanker": return FeeIn.Clanker;
          case "Paired":
          default: return FeeIn.Paired;  // Default to WETH-only fees
        }
      });
      // Encode as LpFeeConversionInfo struct: { feePreference: FeeIn[] }
      lockerData = encodeAbiParameters(
        [{ type: "tuple", components: [{ type: "uint8[]", name: "feePreference" }] }],
        [{ feePreference: feePreferences }]
      );
    }
    
    const lockerConfig = {
      locker: lockerAddress,
      rewardAdmins: rewards.map((r) => r.admin),
      rewardRecipients: rewards.map((r) => r.recipient),
      rewardBps: rewards.map((r) => r.bps),
      tickLower: positions.map((p) => p.tickLower),
      tickUpper: positions.map((p) => p.tickUpper),
      positionBps: positions.map((p) => p.positionBps),
      lockerData,
    };
    
    // MEV module config
    const mevModuleConfig = this.buildMevModuleConfig(config.mevProtection, config.sniperAuction);
    
    // Extension configs
    const extensionConfigs = this.buildExtensionConfigs(config);
    
    return {
      tokenConfig,
      poolConfig,
      lockerConfig,
      mevModuleConfig,
      extensionConfigs,
    };
  }
  
  private generateSalt(): Hex {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2);
    return keccak256(toHex(`${timestamp}-${random}`));
  }
  
  private buildMetadataJson(metadata?: TokenMetadata): string {
    if (!metadata) return "";
    
    const obj: any = {};
    if (metadata.description) obj.description = metadata.description;
    if (metadata.socialMediaUrls?.length) {
      obj.socialMediaUrls = metadata.socialMediaUrls;
    }
    
    return Object.keys(obj).length > 0 ? JSON.stringify(obj) : "";
  }
  
  private buildContextString(context?: ContextConfig): string {
    if (!context) return "";
    
    const parts = [
      context.interface || "ClankerV4-SDK",
      context.platform || "external",
      context.id || "",
    ].filter(Boolean);
    
    return parts.join("|");
  }
  
  private encodePoolData(feeConfig: FeeConfig): Hex {
    // V2 hooks expect poolData to be encoded as PoolInitializationData:
    // struct PoolInitializationData {
    //   address extension;      // Pool extension address (0x0 if none)
    //   bytes extensionData;    // Extension data (empty if none)
    //   bytes feeData;          // The fee configuration struct
    // }
    
    let feeData: Hex;
    
    if (feeConfig.type === "static") {
      // Static fee: PoolStaticConfigVars struct
      // struct PoolStaticConfigVars { uint24 clankerFee; uint24 pairedFee; }
      feeData = encodeAbiParameters(
        parseAbiParameters("uint24, uint24"),
        [feeConfig.clankerFee, feeConfig.pairedFee]
      );
    } else {
      // Dynamic fee: PoolDynamicConfigVars struct
      // struct PoolDynamicConfigVars {
      //   uint24 baseFee;        // min 2500 (0.25%)
      //   uint24 maxLpFee;
      //   uint256 referenceTickFilterPeriod;
      //   uint256 resetPeriod;
      //   int24 resetTickFilter;
      //   uint256 feeControlNumerator;
      //   uint24 decayFilterBps;
      // }
      
      // Validate baseFee >= 2500 (0.25%)
      if (feeConfig.baseFee < 2500) {
        throw new Error("baseFee must be at least 2500 (0.25%)");
      }
      
      feeData = encodeAbiParameters(
        parseAbiParameters("uint24, uint24, uint256, uint256, int24, uint256, uint24"),
        [
          feeConfig.baseFee,
          feeConfig.maxFee,
          BigInt(feeConfig.referenceTickFilterPeriod),
          BigInt(feeConfig.resetPeriod),
          feeConfig.resetTickFilter,
          BigInt(feeConfig.feeControlNumerator),
          feeConfig.decayFilterBps,
        ]
      );
    }
    
    // Wrap in PoolInitializationData struct
    // (address extension, bytes extensionData, bytes feeData)
    return encodeAbiParameters(
      parseAbiParameters("address, bytes, bytes"),
      [
        "0x0000000000000000000000000000000000000000", // No pool extension
        "0x" as Hex, // Empty extension data
        feeData,
      ]
    );
  }
  
  private buildMevModuleConfig(mevProtection?: MevProtection, sniperAuction?: SniperAuctionConfig) {
    // Default to sniperAuctionV2 for best MEV protection
    const protection = mevProtection || "sniperAuctionV2";
    
    let mevModule: Address;
    let mevModuleData: Hex = "0x";
    
    switch (protection) {
      case "none":
        // Use time delay with 0 seconds (effectively no delay)
        mevModule = this.addresses.mevTimeDelay;
        mevModuleData = encodeAbiParameters(parseAbiParameters("uint256"), [BigInt(0)]);
        break;
      case "blockDelay":
        mevModule = this.addresses.mevBlockDelay;
        mevModuleData = encodeAbiParameters(parseAbiParameters("uint256"), [BigInt(1)]);
        break;
      case "timeDelay":
        mevModule = this.addresses.mevTimeDelay;
        mevModuleData = encodeAbiParameters(parseAbiParameters("uint256"), [BigInt(2)]);
        break;
      case "sniperAuctionV0":
        mevModule = this.addresses.sniperAuctionV0;
        // V0 doesn't need config data
        break;
      case "sniperAuctionV2":
        mevModule = this.addresses.sniperAuctionV2;
        // V2 requires FeeConfig: (uint24 startingFee, uint24 endingFee, uint24 secondsToDecay)
        const config = sniperAuction || DEFAULT_SNIPER_AUCTION_CONFIG;
        mevModuleData = encodeAbiParameters(
          parseAbiParameters("uint24, uint24, uint24"),
          [config.startingFee, config.endingFee, config.secondsToDecay]
        );
        break;
      default:
        // Default to sniperAuctionV2 with default config
        mevModule = this.addresses.sniperAuctionV2;
        const defaultConfig = DEFAULT_SNIPER_AUCTION_CONFIG;
        mevModuleData = encodeAbiParameters(
          parseAbiParameters("uint24, uint24, uint24"),
          [defaultConfig.startingFee, defaultConfig.endingFee, defaultConfig.secondsToDecay]
        );
    }
    
    return { mevModule, mevModuleData };
  }
  
  private buildExtensionConfigs(config: DeployConfig) {
    const extensions: Array<{
      extension: Address;
      msgValue: bigint;
      extensionBps: number;
      extensionData: Hex;
    }> = [];
    
    // Vault extension
    if (config.vault && config.vault.percentage > 0) {
      const lockupDays = Math.max(config.vault.lockupDays, 7);
      const lockupDuration = lockupDays * 24 * 60 * 60;
      const vestingDuration = (config.vault.vestingDays || 0) * 24 * 60 * 60;
      
      // Encoding must match VaultExtensionData struct:
      // { address admin, uint256 lockupDuration, uint256 vestingDuration }
      const vaultData = encodeAbiParameters(
        parseAbiParameters("address, uint256, uint256"),
        [config.tokenAdmin, BigInt(lockupDuration), BigInt(vestingDuration)]
      );
      
      extensions.push({
        extension: this.addresses.vault,
        msgValue: BigInt(0),
        extensionBps: Math.min(config.vault.percentage * 100, 9000), // percentage to bps, max 90%
        extensionData: vaultData,
      });
    }
    
    // Dev buy extension
    if (config.devBuy && config.devBuy.ethAmount > 0) {
      const recipient = config.devBuy.recipient || config.tokenAdmin;

      // Encoding must match Univ4EthDevBuyExtensionData struct:
      // { PoolKey pairedTokenPoolKey, uint128 pairedTokenAmountOutMinimum, address recipient }
      // For WETH paired tokens, zero pool key = no intermediate swap needed
      const devBuyData = encodeAbiParameters(
        parseAbiParameters("(address, address, uint24, int24, address), uint128, address"),
        [
          // Empty pool key for direct WETH pairs (no intermediate swap)
          [
            "0x0000000000000000000000000000000000000000",
            "0x0000000000000000000000000000000000000000",
            0,
            0,
            "0x0000000000000000000000000000000000000000",
          ],
          BigInt(0), // pairedTokenAmountOutMinimum
          recipient,
        ]
      );
      
      extensions.push({
        extension: this.addresses.devBuy,
        msgValue: parseEther(config.devBuy.ethAmount.toString()),
        extensionBps: 0, // Dev buy doesn't take from supply
        extensionData: devBuyData,
      });
    }
    
    return extensions;
  }
  
  private calculateTotalEth(config: DeployConfig): bigint {
    let total = BigInt(0);
    
    if (config.devBuy?.ethAmount) {
      total += parseEther(config.devBuy.ethAmount.toString());
    }
    
    return total;
  }
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Format token amount for display.
 */
export function formatTokenAmount(amount: bigint, decimals: number = 18): string {
  return formatEther(amount);
}

/**
 * Parse token amount from string.
 */
export function parseTokenAmount(amount: string): bigint {
  return parseEther(amount);
}

/**
 * Build social media URLs array from individual URLs.
 */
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

// Default export
export default ClankerV4;
