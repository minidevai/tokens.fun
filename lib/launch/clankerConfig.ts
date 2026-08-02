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
import { getChain } from "@/lib/chains/registry";

export const BASE_CHAIN_ID = 8453;
/** Clanker caps the vault (vesting) at 30% of supply, with a 7-day minimum lockup. */
export const CLANKER_VAULT_MAX_PCT = 30;
export const CLANKER_VAULT_MIN_LOCKUP_DAYS = 7;

/**
 * Anti-sniper descending fee, applied to EVERY launch by default.
 * Units are raw Unibps (10000 = 1%); the SDK enforces startingFee/endingFee in
 * [30000, 800000] (3%–80%) and secondsToDecay in [1, 120], with ending<starting.
 * Default 80% → 5% over 120s (matches Clanker's own default): snipers in the
 * first blocks pay up to 80%, decaying to the 5% floor over two minutes; the
 * normal 1–3% dynamic LP fee governs thereafter. Creators can adjust the decay
 * window and floor in the create form (bounded to the SDK's valid ranges).
 */
export interface SniperFees {
  startingFee: number;
  endingFee: number;
  secondsToDecay: number;
}
export const DEFAULT_SNIPER_FEES: SniperFees = {
  startingFee: 800000, // 80%
  endingFee: 50000, // 5%
  secondsToDecay: 120, // 2 min (SDK max)
};

/** Fixed sniper starting fee (80%). The decay window + floor are creator-tunable. */
export const SNIPER_START_FEE = 800000;
/** Creator-editable bounds (of the descending fee), clamped to the SDK's ranges. */
export const SNIPER_FLOOR_MIN_PCT = 3; // SDK minimum endingFee
export const SNIPER_FLOOR_MAX_PCT = 79; // must stay below the 80% start
export const SNIPER_SECONDS_MAX = 120; // SDK maximum secondsToDecay

const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Build a SniperFees from the create form's inputs: a floor percentage and a
 * decay window in seconds. Start is fixed at 80%. Both inputs are clamped to the
 * SDK's valid ranges so a deploy can never revert on an out-of-range fee.
 */
export function sniperFeesFromInput(floorPct: number, seconds: number): SniperFees {
  const floor = Number.isFinite(floorPct) ? floorPct : 5;
  const secs = Number.isFinite(seconds) ? seconds : SNIPER_SECONDS_MAX;
  return {
    startingFee: SNIPER_START_FEE,
    endingFee: Math.round(clampNum(floor, SNIPER_FLOOR_MIN_PCT, SNIPER_FLOOR_MAX_PCT) * 10000),
    secondsToDecay: Math.round(clampNum(secs, 1, SNIPER_SECONDS_MAX)),
  };
}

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
  /** Target chain (8453 Base | 4663 Robinhood). Defaults to Base. The SDK resolves
   *  WETH + the dynamic-fee hook per chain, so only this id needs to change. */
  chainId?: number;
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

  const chainId = input.chainId ?? BASE_CHAIN_ID;
  // Per-chain fee model, driven by getChain().feeType (never hardcoded here).
  // Base AND Arbitrum run the dynamic hook (Dynamic3 == MINI's config, 1–3%) with a
  // descending sniper fee — both factories have the dynamic hook enabled (verified
  // on-chain). Robinhood's factory has ONLY the static hook enabled: its dynamic hook
  // (0x65efDF8C…) is deployed but reverts HookNotEnabled on deploy, so Robinhood uses
  // a flat static fee and the anti-sniper descending fee runs in the MEV module.
  const feeType = getChain(chainId).feeType;
  const isStatic = feeType === "static";

  const config: ClankerTokenV4 = {
    name: input.name,
    symbol: input.symbol,
    image: input.image || input.tokenURI,
    chainId: chainId as ClankerTokenV4["chainId"],
    tokenAdmin: input.creator,
    metadata: {
      description: input.metadata?.description ?? "",
      socialMediaUrls: input.metadata?.socialMediaUrls ?? [],
      auditUrls: [],
    },
    context: { interface: "tokens.fun", platform: "Crystals", messageId: "", id: "" },
    pool: { pairedToken: "WETH", positions: LAUNCH_POSITIONS },
    fees: (isStatic ? FEE_CONFIGS.StaticBasic : FEE_CONFIGS.Dynamic3) as NonNullable<
      ClankerTokenV4["fees"]
    >,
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

  // Anti-sniper descending fee. On dynamic chains the fee hook consumes it; on
  // static chains (Robinhood) the SDK feeds the SAME sniperFees into the MEV
  // module (verified in the SDK's mevModuleData encoder), so setting it on both
  // makes the create-form slider control the sniper on every chain.
  config.sniperFees = input.sniperFees ?? DEFAULT_SNIPER_FEES;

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
