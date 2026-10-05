import { decodeEventLog } from "viem";
import { LOCKER_EVENTS_ABI } from "./abi";

export interface RawLog { address: string; topics: readonly string[]; data: string; logIndex: number }
export interface ClaimRef { locker: string; token: string; logIndex: number }
export interface TokenRewardConfig {
  recipients: string[];
  currency0: string;
  /** True when this claim's token is EarnKit-sourced with 4 reward slots — see roleFor(). */
  earnkitBonusSlot?: boolean;
}
export interface AttributedDeposit {
  logIndex: number; claimLogIndex: number; locker: string; token: string;
  slot: number; feeOwner: string; feeToken: string; amount: bigint;
}
export class AttributionError extends Error {}

type Decoded =
  | { kind: "store"; log: RawLog; sender: string; feeOwner: string; feeToken: string; amount: bigint }
  | { kind: "swap"; log: RawLog; locker: string }
  | { kind: "claim"; log: RawLog; locker: string; token: string; rewards0: readonly bigint[]; rewards1: readonly bigint[] };

function decode(log: RawLog, feeLocker: string, lockers: Set<string>): Decoded | null {
  const addr = log.address.toLowerCase();
  if (addr !== feeLocker && !lockers.has(addr)) return null;
  let d;
  try {
    d = decodeEventLog({ abi: LOCKER_EVENTS_ABI, topics: log.topics as [`0x${string}`, ...`0x${string}`[]], data: log.data as `0x${string}` });
  } catch {
    return null; // other events on the same contracts
  }
  if (d.eventName === "StoreTokens" && addr === feeLocker) {
    return { kind: "store", log, sender: d.args.sender.toLowerCase(), feeOwner: d.args.feeOwner.toLowerCase(), feeToken: d.args.token.toLowerCase(), amount: d.args.amount };
  }
  if (d.eventName === "FeesSwapped" && lockers.has(addr)) return { kind: "swap", log, locker: addr };
  if (d.eventName === "ClaimedRewards" && lockers.has(addr)) {
    return { kind: "claim", log, locker: addr, token: d.args.token.toLowerCase(), rewards0: d.args.rewards0, rewards1: d.args.rewards1 };
  }
  return null;
}

export function listClaims(logs: RawLog[], lockers: string[]): ClaimRef[] {
  const set = new Set(lockers.map((l) => l.toLowerCase()));
  return [...logs]
    .sort((a, b) => a.logIndex - b.logIndex)
    .map((l) => decode(l, "", set))
    .filter((d): d is Extract<Decoded, { kind: "claim" }> => d?.kind === "claim")
    .map((d) => ({ locker: d.locker, token: d.token, logIndex: d.log.logIndex }));
}

/**
 * Onchain-verified rule (2026-09-30, 403/403 Base, 2177/2177 Robinhood, 2/2 Arbitrum):
 * for each fee currency the locker emits StoreTokens per non-zero slot in slot order,
 * then FeesSwapped if that currency was swapped, and finally ClaimedRewards(token, …,
 * rewards0[], rewards1[]). A deposit belongs to the next ClaimedRewards from the same
 * locker. Slot = next recipient index ≥ cursor matching feeOwner; the cursor resets at
 * FeesSwapped. Per-slot sums must equal rewards0/rewards1 exactly.
 */
export function attributeReceipt(
  logs: RawLog[],
  opts: { feeLocker: string; lockers: string[]; configFor: (c: ClaimRef) => TokenRewardConfig | null },
): { deposits: AttributedDeposit[]; orphanDepositsFromUnknownSender: RawLog[]; leftoverDeposits: RawLog[] } {
  const feeLocker = opts.feeLocker.toLowerCase();
  const lockers = new Set(opts.lockers.map((l) => l.toLowerCase()));
  const pending = new Map<string, Decoded[]>();
  const orphans: RawLog[] = [];
  const deposits: AttributedDeposit[] = [];

  for (const log of [...logs].sort((a, b) => a.logIndex - b.logIndex)) {
    const d = decode(log, feeLocker, lockers);
    if (!d) continue;
    if (d.kind === "store") {
      if (!lockers.has(d.sender)) { orphans.push(log); continue; }
      pending.set(d.sender, [...(pending.get(d.sender) ?? []), d]);
      continue;
    }
    if (d.kind === "swap") { pending.set(d.locker, [...(pending.get(d.locker) ?? []), d]); continue; }

    const seg = pending.get(d.locker) ?? [];
    pending.set(d.locker, []);
    const claim: ClaimRef = { locker: d.locker, token: d.token, logIndex: log.logIndex };
    const cfg = opts.configFor(claim);
    if (!cfg) continue;

    const recips = cfg.recipients.map((r) => r.toLowerCase());
    const c0 = cfg.currency0.toLowerCase();
    const sum0 = recips.map(() => BigInt(0));
    const sum1 = recips.map(() => BigInt(0));
    const out: AttributedDeposit[] = [];
    let cursor = 0;
    for (const s of seg) {
      if (s.kind === "swap") { cursor = 0; continue; }
      if (s.kind !== "store") continue;
      let slot = recips.findIndex((r, k) => k >= cursor && r === s.feeOwner);
      if (slot < 0) slot = recips.indexOf(s.feeOwner);
      if (slot < 0) throw new AttributionError(`deposit log ${s.log.logIndex} owner ${s.feeOwner} not a recipient of ${d.token}`);
      cursor = slot + 1;
      (s.feeToken === c0 ? sum0 : sum1)[slot] += s.amount;
      out.push({ logIndex: s.log.logIndex, claimLogIndex: log.logIndex, locker: d.locker, token: d.token, slot, feeOwner: s.feeOwner, feeToken: s.feeToken, amount: s.amount });
    }
    const ok = sum0.every((v, i) => v === (d.rewards0[i] ?? BigInt(0))) && sum1.every((v, i) => v === (d.rewards1[i] ?? BigInt(0)));
    if (!ok) throw new AttributionError(`per-slot sums != rewards arrays for ${d.token} at log ${log.logIndex}`);
    deposits.push(...out);
  }
  const leftoverDeposits = [...pending.values()].flat()
    .filter((d): d is Extract<Decoded, { kind: "store" }> => d.kind === "store")
    .map((d) => d.log)
    .sort((a, b) => a.logIndex - b.logIndex);
  return { deposits, orphanDepositsFromUnknownSender: orphans, leftoverDeposits };
}
