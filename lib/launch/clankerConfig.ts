/**
 * Pure mapping: an EarnKit launch → a Clanker v4 deploy config (no I/O; clankerDeploy.ts sends it).
 *
 *   - Base (8453), paired against WETH.
 *   - fees = FEE_CONFIGS.Dynamic3: the dynamic hook (base 1%, max 3%), field-for-field MINI's on-chain config.
 *   - anti-sniper descending fee 80% → 5% over 120s on every launch.
 *   - liquidity = POOL_POSITIONS.Project: five positions with depth near the launch price, so a small buy
 *     can't punch through (POOL_POSITIONS.Standard spreads one thin position over the whole range).
 *   - reward recipients delivered in WETH (token:"Paired"); see clankerRewards.ts.
 */
import { FEE_CONFIGS, POOL_POSITIONS, type ClankerTokenV4 } from "clanker-sdk";
import type { Address } from "viem";
import type { ClankerRewardRecipient } from "./clankerRewards";

export const BASE_CHAIN_ID = 8453;

/** Raw Unibps (10000 = 1%); the SDK bounds these to [30000, 800000] and 1–120s. */
export interface SniperFees {
  startingFee: number;
  endingFee: number;
  secondsToDecay: number;
}
export const DEFAULT_SNIPER_FEES: SniperFees = {
  startingFee: 800000, // 80%
  endingFee: 50000, // 5%
  secondsToDecay: 120,
};

export interface ClankerLaunchInput {
  name: string;
  symbol: string;
  /** The token image (https or ipfs). Clanker builds its own metadata from it. */
  image: string;
  /** Token admin and the creator's reward recipient. */
  creator: Address;
  recipients: ClankerRewardRecipient[];
  description?: string;
}

export function buildClankerConfig(input: ClankerLaunchInput): ClankerTokenV4 {
  if (input.recipients.reduce((s, r) => s + r.bps, 0) !== 10000) {
    throw new Error("Clanker reward recipients must sum to 10000 bps");
  }
  return {
    name: input.name,
    symbol: input.symbol,
    image: input.image,
    chainId: BASE_CHAIN_ID,
    tokenAdmin: input.creator,
    metadata: { description: input.description ?? "", socialMediaUrls: [], auditUrls: [] },
    context: { interface: "tokens.fun", platform: "EarnKit", messageId: "", id: "" },
    pool: { pairedToken: "WETH", positions: POOL_POSITIONS.Project },
    fees: FEE_CONFIGS.Dynamic3 as NonNullable<ClankerTokenV4["fees"]>,
    rewards: {
      recipients: input.recipients.map((r) => ({ admin: r.admin, recipient: r.recipient, bps: r.bps, token: r.token })),
    },
    sniperFees: DEFAULT_SNIPER_FEES,
    vanity: false,
  };
}
