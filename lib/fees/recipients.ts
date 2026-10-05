import type { RecipientUpdate, Role } from "./types";
import { MINI_TOKEN } from "./config";

/** Recipients as of (block, logIndex): start from current, undo every update that happened after it. */
export function recipientsAt(current: string[], updates: RecipientUpdate[], block: bigint, logIndex: number): string[] {
  const r = current.map((a) => a.toLowerCase());
  const later = updates
    .filter((u) => u.blockNumber > block || (u.blockNumber === block && u.logIndex > logIndex))
    .sort((a, b) => (a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : a.blockNumber > b.blockNumber ? -1 : 1));
  for (const u of later) r[u.rewardIndex] = u.oldRecipient.toLowerCase();
  return r;
}

const SLOT_ROLES: Role[] = ["platform", "creator", "mini_buyback", "referrer"];

/**
 * Role per on-chain reward slot. Slots 0-2 (platform/Safe, creator, MINI buyback) are the same for
 * every token, EarnKit-sourced or not. Slot 3 is the only one that differs: `earnkitBonusSlot` must
 * be true only for an EarnKit-sourced (source = 'earnkit') token that has 4 reward slots — an
 * earlier 3-slot EarnKit coin never reaches slot 3, so it keeps the old (non-existent) mapping, and
 * a main-caller referral coin's slot 3 stays "referrer".
 */
export function roleFor(token: string, slot: number, earnkitBonusSlot = false): Role | null {
  if (token.toLowerCase() === MINI_TOKEN) return "mini_owner";
  if (slot === 3 && earnkitBonusSlot) return "builder_bonus";
  return SLOT_ROLES[slot] ?? null;
}

/**
 * MINI, or any token whose slot-0 recipient at claim time is one of the platform wallets. `earnkitSafe`
 * additionally tracks a token whose slot 0 is EarnKit's Safe — pass it ONLY when the caller has
 * already verified this specific token's source is 'earnkit' (the lockers are shared by every
 * Clanker deploy, so an arbitrary third-party token could otherwise put the Safe in slot 0 and get
 * counted as ours).
 */
export function isTrackedToken(
  token: string,
  recipientsAtClaim: string[],
  platforms: Set<string> | string[],
  earnkitSafe?: string | null,
): boolean {
  if (token.toLowerCase() === MINI_TOKEN) return true;
  const slot0 = (recipientsAtClaim[0] ?? "").toLowerCase();
  for (const p of platforms) if (p.toLowerCase() === slot0) return true;
  if (earnkitSafe && earnkitSafe.toLowerCase() === slot0) return true;
  return false;
}

export function chunkRanges(from: bigint, to: bigint, size: bigint): Array<[bigint, bigint]> {
  const out: Array<[bigint, bigint]> = [];
  for (let a = from; a <= to; a += size) {
    const b = a + size - BigInt(1);
    out.push([a, b > to ? to : b]);
  }
  return out;
}
