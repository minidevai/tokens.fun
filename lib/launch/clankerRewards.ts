/**
 * The reward split for tokens.fun coins (v3, 2026-10-28): EarnKit's Safe 60 / creator 40, of the 80% left after
 * Clanker's fixed 20%. MINI's 10% ended with v3. Both slots are paid in WETH (`token: "Paired"`).
 *
 * Coins launched before keep the split they were minted with (Safe 50/creator 40/MINI 10, or the v2.5 4-slot
 * split); EarnKit reads each coin's on-chain split and accepts each of those exact slot orders.
 */
import type { Address } from "viem";

/** Which token a recipient accrues fees in. "Paired" = WETH via fee conversion. */
export type ClankerFeeIn = "Both" | "Paired" | "Clanker";

export interface ClankerRewardRecipient {
  /** Address allowed to change this slot's recipient/admin after launch. */
  admin: Address;
  /** Address that receives the fees. */
  recipient: Address;
  /** Share in bps of the post-Clanker pool. All slots sum to 10000. */
  bps: number;
  token: ClankerFeeIn;
}

export const EARNKIT_REWARD_BPS = { safe: 6000, creator: 4000 } as const;

/** Safe first (index 0 is the platform slot the fee indexer reads), then the creator. Throws on a shared wallet. */
export function buildEarnKitRewardRecipients(w: { safe: Address; creator: Address }): ClankerRewardRecipient[] {
  if (w.safe.toLowerCase() === w.creator.toLowerCase()) {
    throw new Error("EarnKit reward wallets must be distinct (Safe, creator)");
  }
  return [
    { admin: w.safe, recipient: w.safe, bps: EARNKIT_REWARD_BPS.safe, token: "Paired" },
    { admin: w.creator, recipient: w.creator, bps: EARNKIT_REWARD_BPS.creator, token: "Paired" },
  ];
}
