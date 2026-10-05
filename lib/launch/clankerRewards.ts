/**
 * Clanker reward-recipient split for tokens.fun launches.
 *
 * Clanker takes a fixed 20% protocol cut off the top of all LP fees; these bps
 * divide the remaining 80%. Every recipient uses `token: "Paired"` so the
 * fee-conversion locker delivers each share in WETH (the paired token).
 *
 * Split (of the post-cut pool):
 *   no referral   → platform 50 / creator 40 / MINI-buyback 10
 *   with referral → platform 45 / creator 40 / MINI-buyback 10 / referrer 5
 * The referrer's 5% is drawn from the platform slice; creator + MINI are fixed.
 */
import type { Address } from "viem";

/** Which token a recipient accrues fees in. "Paired" = WETH via fee conversion. */
export type ClankerFeeIn = "Both" | "Paired" | "Clanker";

export interface ClankerRewardRecipient {
  /** Address allowed to change this slot's recipient/admin post-deploy. */
  admin: Address;
  /** Address that receives the fees. */
  recipient: Address;
  /** Share in bps of the creator's (post-protocol) pool. All slots sum to 10000. */
  bps: number;
  token: ClankerFeeIn;
}

export interface RewardWallets {
  platform: Address;
  creator: Address;
  miniBuyback: Address;
  /** Present only when the launch carries a referral. */
  referrer?: Address;
}

export const CLANKER_REWARD_BPS = {
  noReferral: { platform: 5000, creator: 4000, miniBuyback: 1000 },
  withReferral: { platform: 4500, creator: 4000, miniBuyback: 1000, referrer: 500 },
} as const;

/**
 * Human-readable label for each reward slot, in the SAME order the recipients are
 * built below (index 0 = platform, 1 = creator, 2 = MINI buyback, 3 = referrer).
 * Kept in this file so the labels can never drift from buildClankerRewardRecipients.
 * Used by the admin UI to show WHERE fees go instead of a bare "Reward Index N".
 */
export const CLANKER_REWARD_ROLE_LABELS = [
  "Platform Wallet",
  "Token Creator Wallet",
  "MINI Buyback Wallet",
  "Referrer Wallet",
] as const;

/** Label a reward slot by its on-chain index (order matches buildClankerRewardRecipients). */
export function clankerRewardRoleLabel(index: number): string {
  return CLANKER_REWARD_ROLE_LABELS[index] ?? `Reward Slot ${index}`;
}

/**
 * EarnKit launches (v2.5): platform = EarnKit's Safe 30 / creator 40 / MINI buyback 10 / builder
 * bonus 20, of the post-cut pool. Index 0 is the Safe, not ADMIN_WALLET — the revenue indexer
 * (lib/fees) must recognize EARNKIT_SAFE as a platform wallet for source = 'earnkit' tokens, or
 * these coins' platform revenue (and everything else) is invisible to it.
 */
export const EARNKIT_REWARD_BPS = { platform: 3000, creator: 4000, miniBuyback: 1000, bonus: 2000 } as const;

/**
 * Role labels for an EarnKit-sourced coin's reward slots, in the SAME order
 * buildEarnKitRewardRecipients builds them (0 = platform Safe, 1 = creator, 2 = MINI
 * buyback, 3 = builder bonus wallet). Used in place of CLANKER_REWARD_ROLE_LABELS
 * wherever a token is known to be EarnKit's (source === "earnkit") — index 3 there
 * reads "Referrer Wallet", which is wrong for an EarnKit coin.
 */
export const EARNKIT_ROLE_LABELS = [
  "Platform Wallet",
  "Token Creator Wallet",
  "MINI Buyback Wallet",
  "Builder Bonus Wallet",
] as const;

/** Label an EarnKit coin's reward slot by its on-chain index. */
export function earnkitRewardRoleLabel(index: number): string {
  return EARNKIT_ROLE_LABELS[index] ?? `Reward Slot ${index}`;
}

/**
 * Build the Clanker reward-recipient array for an EarnKit-sourced launch: platform
 * (EarnKit's Safe) / creator / MINI buyback / builder bonus wallet. The Safe
 * administers every slot but the creator's, so a leaked bonus-wallet key can't
 * redirect fees. Throws if the bps don't sum to exactly 10000, or if any two wallets are the same.
 */
export function buildEarnKitRewardRecipients(w: {
  safe: Address;
  creator: Address;
  miniBuyback: Address;
  bonus: Address;
}): ClankerRewardRecipient[] {
  const slot = (recipient: Address, admin: Address, bps: number): ClankerRewardRecipient => ({
    admin,
    recipient,
    bps,
    token: "Paired",
  });
  // A shared wallet would misroute a slot for every coin (or hand the bonus key a creator slot).
  const wallets = [w.safe, w.creator, w.miniBuyback, w.bonus].map((a) => a.toLowerCase());
  if (new Set(wallets).size !== wallets.length) {
    throw new Error("EarnKit reward wallets must be distinct (Safe, creator, MINI buyback, builder bonus)");
  }
  const r = [
    slot(w.safe, w.safe, EARNKIT_REWARD_BPS.platform),
    slot(w.creator, w.creator, EARNKIT_REWARD_BPS.creator),
    slot(w.miniBuyback, w.safe, EARNKIT_REWARD_BPS.miniBuyback),
    slot(w.bonus, w.safe, EARNKIT_REWARD_BPS.bonus),
  ];
  if (r.reduce((a, x) => a + x.bps, 0) !== 10000) {
    throw new Error("EarnKit reward bps must sum to 10000");
  }
  return r;
}

/**
 * Build the Clanker reward-recipient array (max 7; we use 3 or 4). Throws if the
 * bps don't sum to exactly 10000 — a guard against a mis-edited split table.
 */
export function buildClankerRewardRecipients(wallets: RewardWallets): ClankerRewardRecipient[] {
  const paired = (address: Address, bps: number): ClankerRewardRecipient => ({
    admin: address,
    recipient: address,
    bps,
    token: "Paired",
  });

  const recipients = wallets.referrer
    ? [
        paired(wallets.platform, CLANKER_REWARD_BPS.withReferral.platform),
        paired(wallets.creator, CLANKER_REWARD_BPS.withReferral.creator),
        paired(wallets.miniBuyback, CLANKER_REWARD_BPS.withReferral.miniBuyback),
        paired(wallets.referrer, CLANKER_REWARD_BPS.withReferral.referrer),
      ]
    : [
        paired(wallets.platform, CLANKER_REWARD_BPS.noReferral.platform),
        paired(wallets.creator, CLANKER_REWARD_BPS.noReferral.creator),
        paired(wallets.miniBuyback, CLANKER_REWARD_BPS.noReferral.miniBuyback),
      ];

  const sum = recipients.reduce((acc, r) => acc + r.bps, 0);
  if (sum !== 10000) {
    throw new Error(`Clanker reward bps must sum to 10000, got ${sum}`);
  }
  return recipients;
}
