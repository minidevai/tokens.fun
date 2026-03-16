// ClankerV4 Contract Addresses on Base (Chain ID: 8453)
export const CLANKER_CONTRACTS = {
  // Core
  Factory: "0x1525fE6d64235e2E27396748eccDF9BA4b0512aB",
  FeeLocker: "0x737Ab4Af4f4d2FC4a52D1399f70a33E390499f8E",
  
  // Hooks
  HookStaticFee: "0x73E74c090446ad7c9745EBa3c26F3E1a9680E8CC",
  HookDynamicFee: "0xab29E4cb49980a6aC152515bb69470e0dEDC68cC",
  HookStaticFeeV2: "0x1f6C7744a0B0393db8E96D3aaA023146828028cC",
  HookDynamicFeeV2: "0x7deBE6943ACEFE85c4EE81Aadd736466e07528cC",
  
  // Lockers
  LpLockerMultiple: "0x3Fa6e767B48e0f24aF3753F432669C1ac2bd7437",
  LpLockerFeeConversion: "0x9e922A1Fd4Bcf296D96e891DA6714A0286a316f9",
  
  // Extensions
  Vault: "0xAc94FBBd8FE7Ca4ce453d8B589aC4f2A367c6105",
  DevBuy: "0xb189aF8AC989107c2F7B72aAC0C8F6a1F0f25F05",
  
  // Common tokens
  WETH: "0x4200000000000000000000000000000000000006",
  
  // MINI token (for buyback and burn)
  MINI: "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
  
  // Burn address (tokens sent here are permanently removed from circulation)
  BURN_ADDRESS: "0x000000000000000000000000000000000000dEaD",
} as const;

// ClankerFeeLocker ABI - for claiming LP fees
export const CLANKER_FEE_LOCKER_ABI = [
  {
    name: "claim",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [],
  },
  {
    name: "availableFees",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "feeOwner", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

// ClankerLpLockerFeeConversion ABI - for managing reward recipients/admins
export const CLANKER_LP_LOCKER_FEE_CONVERSION_ABI = [
  {
    name: "updateRewardAdmin",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "rewardIndex", type: "uint256" },
      { name: "newAdmin", type: "address" },
    ],
    outputs: [],
  },
  {
    name: "updateRewardRecipient",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "rewardIndex", type: "uint256" },
      { name: "newRecipient", type: "address" },
    ],
    outputs: [],
  },
  {
    name: "updateFeePreference",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "rewardIndex", type: "uint256" },
      { name: "newFeePreference", type: "uint8" }, // 0 = Both, 1 = Paired, 2 = Clanker
    ],
    outputs: [],
  },
  // View function to get token reward info - returns TokenRewardInfo struct
  {
    name: "tokenRewards",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          { name: "poolKey", type: "tuple", components: [
            { name: "currency0", type: "address" },
            { name: "currency1", type: "address" },
            { name: "fee", type: "uint24" },
            { name: "tickSpacing", type: "int24" },
            { name: "hooks", type: "address" },
          ]},
          { name: "positionId", type: "uint256" },
          { name: "numPositions", type: "uint256" },
          { name: "rewardBps", type: "uint16[]" },
          { name: "rewardAdmins", type: "address[]" },
          { name: "rewardRecipients", type: "address[]" },
        ],
      },
    ],
  },
] as const;

// ClankerVault ABI - for claiming vaulted tokens
export const CLANKER_VAULT_ABI = [
  {
    name: "claim",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
  },
  {
    name: "editAllocationAdmin",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "newAdmin", type: "address" },
    ],
    outputs: [],
  },
  {
    name: "amountAvailableToClaim",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "allocation",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        name: "",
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
] as const;

// ERC20 ABI for token balance checks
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

// Fee preference enum
export enum FeePreference {
  Both = 0,
  Paired = 1,
  Clanker = 2,
}

export type RewardInfo = {
  index: number;
  admin: string;
  recipient: string;
  bps: number; // basis points (100 = 1%)
};

export type VaultInfo = {
  admin: string;
  totalAmount: bigint;
  claimedAmount: bigint;
  lockupEnd: number;
  vestingEnd: number;
  availableToClaim: bigint;
};
