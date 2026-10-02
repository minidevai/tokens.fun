import { parseAbi, parseAbiItem } from "viem";

// Verified against deployed Clanker v4 sources on Base/Robinhood/Arbitrum (2026-09-30).
export const CLAIMED_REWARDS = parseAbiItem(
  "event ClaimedRewards(address indexed token, uint256 amount0, uint256 amount1, uint256[] rewards0, uint256[] rewards1)",
);
export const FEES_SWAPPED = parseAbiItem(
  "event FeesSwapped(address indexed token, address indexed rewardToken, uint256 amountSwapped, address indexed swappedToken, uint256 amountOut)",
);
export const REWARD_RECIPIENT_UPDATED = parseAbiItem(
  "event RewardRecipientUpdated(address indexed token, uint256 indexed rewardIndex, address oldRecipient, address newRecipient)",
);
export const STORE_TOKENS = parseAbiItem(
  "event StoreTokens(address indexed sender, address indexed feeOwner, address indexed token, uint256 balance, uint256 amount)",
);
export const CLAIM_TOKENS = parseAbiItem(
  "event ClaimTokens(address indexed feeOwner, address indexed token, uint256 amountClaimed)",
);
export const CLAIM_TOKENS_PERMISSIONED = parseAbiItem(
  "event ClaimTokensPermissioned(address indexed feeOwner, address indexed token, address recipient, uint256 amountClaimed)",
);
export const WETH_TRANSFER = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);
export const DOPPLER_COLLECT = parseAbiItem(
  "event Collect(bytes32 indexed poolId, uint256 fees0, uint256 fees1)",
);

export const LOCKER_EVENTS_ABI = [CLAIMED_REWARDS, FEES_SWAPPED, STORE_TOKENS] as const;

export const LOCKER_READ_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct TokenRewardInfo { address token; PoolKey poolKey; uint256 positionId; uint256 numPositions; uint16[] rewardBps; address[] rewardAdmins; address[] rewardRecipients; }",
  "function tokenRewards(address token) view returns (TokenRewardInfo)",
]);
export const FEE_LOCKER_READ_ABI = parseAbi([
  "function availableFees(address feeOwner, address token) view returns (uint256)",
]);
export const ERC20_DECIMALS_ABI = parseAbi(["function decimals() view returns (uint8)"]);
