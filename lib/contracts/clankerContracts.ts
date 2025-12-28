// Clanker V4 Contract Addresses on Base (Chain ID: 8453)
export const CLANKER_CONTRACTS = {
  // Core contracts
  ClankerFeeLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68",
  ClankerLpLockerFeeConversion: "0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496",
  ClankerVault: "0x8E845EAd15737bF71904A30BdDD3aEE76d6ADF6C",
  
  // Common tokens
  WETH: "0x4200000000000000000000000000000000000006",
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
    name: "getVaultInfo",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      { name: "admin", type: "address" },
      { name: "totalAmount", type: "uint256" },
      { name: "claimedAmount", type: "uint256" },
      { name: "lockupEnd", type: "uint256" },
      { name: "vestingEnd", type: "uint256" },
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
