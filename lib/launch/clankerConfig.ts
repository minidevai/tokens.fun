/**
 * Pure mapping: a tokens.fun launch request → a Clanker v4 deploy config.
 *
 * Encodes the verified economics (see the migration spec):
 *   - Base (8453), WETH-paired, standard single-position liquidity
 *   - fees = FEE_CONFIGS.Dynamic3 — the SDK preset that is field-for-field MINI's
 *     on-chain config (base 1% / max 3%), and auto-selects the V2 dynamic hook
 *     0xd60D…068Cc via the SDK's encodeFeeConfig.
 *   - reward recipients delivered in WETH (token:"Paired") — see clankerRewards.ts
 *   - optional dev buy (creator buys their own token in the deploy tx)
 *   - optional vault/vesting (Clanker caps at 30% supply, min 7-day lockup)
 *
 * This function does no I/O. It is heavily unit-tested; the deploy executor
 * (clankerDeploy.ts) feeds its output straight to `Clanker.deploy`.
 */
import { FEE_CONFIGS, POOL_POSITIONS, type ClankerTokenV4 } from "clanker-sdk";

/**
 * Liquidity distribution. MINI's verified on-chain positions are a field-for-field
 * match to POOL_POSITIONS.Project — five positions with the bulk of liquidity
 * concentrated near the launch price, thinning out further away. This is what
 * gives a launch real depth. POOL_POSITIONS.Standard (a single uniform position
 * spread thin across the whole range) leaves shallow depth near launch and lets a
 * small buy punch through and spike the price — the failure mode we must avoid.
 */
const LAUNCH_POSITIONS = POOL_POSITIONS.Project;
import type { Address } from "viem";
import type { ClankerRewardRecipient } from "./clankerRewards";

export const BASE_CHAIN_ID = 8453;
/** Clanker caps the vault (vesting) at 30% of supply, with a 7-day minimum lockup. */
export const CLANKER_VAULT_MAX_PCT = 30;
export const CLANKER_VAULT_MIN_LOCKUP_DAYS = 7;

/**
 * Aggressive anti-sniper descending fee, applied to EVERY launch by default.
 * Units are raw Unibps (10000 = 1%); the SDK enforces startingFee/endingFee in
 * [30000, 800000] (3%–80%) and secondsToDecay in [1, 120], with ending<starting.
 * 80% → 3% over 45s: snipers in the first blocks pay up to 80%, decaying to the
 * 3% floor; the normal 1–3% dynamic LP fee governs thereafter.
 */
export interface SniperFees {
  startingFee: number;
  endingFee: number;
  secondsToDecay: number;
}
export const DEFAULT_SNIPER_FEES: SniperFees = {
  startingFee: 800000, // 80%
  endingFee: 30000, // 3% (SDK minimum)
  secondsToDecay: 45,
};

export interface ClankerVaultInput {
  /** % of total supply to lock (1–30). */
  percentage: number;
  /** Cliff in days (>= 7). Fully locked during this window. */
  lockupDays: number;
  /** Optional linear vesting in days after the cliff. */
  vestingDays?: number;
  /** Defaults to the token admin/creator if omitted. */
  recipient?: Address;
}

export interface ClankerLaunchInput {
  name: string;
  symbol: string;
  /** Legacy field (Doppler tokenURI / IPFS metadata JSON). Kept for callers. */
  tokenURI: string;
  /**
   * The token IMAGE url (https or ipfs://…). Clanker's `image` field is the image,
   * NOT a metadata-JSON URI — Clanker builds its own metadata from image + fields.
   * Falls back to tokenURI only if no image is supplied.
   */
  image?: string;
  /** Token admin + fee-config owner (creator; agent treasury for agent tokens). */
  creator: Address;
  /** Pre-built reward split (see buildClankerRewardRecipients). */
  recipients: ClankerRewardRecipient[];
  /** Optional initial buy executed in the deploy tx, in ETH. Omit/0 = no dev buy. */
  devBuyEth?: number;
  vault?: ClankerVaultInput;
  /** Anti-sniper descending fee. Defaults to DEFAULT_SNIPER_FEES (on for every launch). */
  sniperFees?: SniperFees;
  metadata?: {
    description?: string;
    socialMediaUrls?: { platform: string; url: string }[];
  };
}

const DAY_SECONDS = 86_400;

export function buildClankerConfig(input: ClankerLaunchInput): ClankerTokenV4 {
  if (input.recipients.reduce((s, r) => s + r.bps, 0) !== 10000) {
    throw new Error("Clanker reward recipients must sum to 10000 bps");
  }

  const config: ClankerTokenV4 = {
    name: input.name,
    symbol: input.symbol,
    image: input.image || input.tokenURI,
    chainId: BASE_CHAIN_ID,
    tokenAdmin: input.creator,
    metadata: {
      description: input.metadata?.description ?? "",
      socialMediaUrls: input.metadata?.socialMediaUrls ?? [],
      auditUrls: [],
    },
    context: { interface: "tokens.fun", platform: "Crystals", messageId: "", id: "" },
    pool: { pairedToken: "WETH", positions: LAUNCH_POSITIONS },
    // Dynamic3 == MINI's on-chain config; the SDK routes it to the V2 hook.
    fees: FEE_CONFIGS.Dynamic3 as NonNullable<ClankerTokenV4["fees"]>,
    // Anti-sniper descending fee — applied to every launch (see DEFAULT_SNIPER_FEES).
    sniperFees: input.sniperFees ?? DEFAULT_SNIPER_FEES,
    rewards: {
      recipients: input.recipients.map((r) => ({
        admin: r.admin,
        recipient: r.recipient,
        bps: r.bps,
        token: r.token,
      })),
    },
    vanity: false,
  };

  if (input.devBuyEth && input.devBuyEth > 0) {
    config.devBuy = { ethAmount: input.devBuyEth };
  }

  if (input.vault) {
    if (input.vault.percentage <= 0 || input.vault.percentage > CLANKER_VAULT_MAX_PCT) {
      throw new Error(
        `Clanker vault percentage must be 1–${CLANKER_VAULT_MAX_PCT}, got ${input.vault.percentage}`,
      );
    }
    if (input.vault.lockupDays < CLANKER_VAULT_MIN_LOCKUP_DAYS) {
      throw new Error(
        `Clanker vault lockup must be >= ${CLANKER_VAULT_MIN_LOCKUP_DAYS} days, got ${input.vault.lockupDays}`,
      );
    }
    config.vault = {
      percentage: input.vault.percentage,
      lockupDuration: input.vault.lockupDays * DAY_SECONDS,
      vestingDuration: (input.vault.vestingDays ?? 0) * DAY_SECONDS,
      ...(input.vault.recipient ? { recipient: input.vault.recipient } : {}),
    };
  }

  return config;
}
