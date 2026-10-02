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

export function roleFor(token: string, slot: number): Role | null {
  if (token.toLowerCase() === MINI_TOKEN) return "mini_owner";
  return SLOT_ROLES[slot] ?? null;
}

/** MINI, or any token whose slot-0 recipient at claim time is one of the platform wallets. */
export function isTrackedToken(token: string, recipientsAtClaim: string[], platforms: Set<string> | string[]): boolean {
  if (token.toLowerCase() === MINI_TOKEN) return true;
  const slot0 = (recipientsAtClaim[0] ?? "").toLowerCase();
  for (const p of platforms) if (p.toLowerCase() === slot0) return true;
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
