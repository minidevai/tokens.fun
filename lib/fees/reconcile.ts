import { FEE_LOCKER_READ_ABI } from "./abi";
import type { ClankerChainFeeConfig } from "./config";
import type { IndexerClient } from "./clankerIndexer";
import type { FeeStore, FlowTotal } from "./store";

export interface Mismatch { feeOwner: string; feeToken: string; expected: bigint; onchain: bigint }

export class ReconciliationError extends Error {
  constructor(public chainId: number, public mismatches: Mismatch[]) {
    super(`chain ${chainId}: ${mismatches.length} fee-locker balance mismatch(es): ` +
      mismatches.map((m) => `${m.feeOwner}/${m.feeToken} expected ${m.expected} onchain ${m.onchain}`).join("; "));
  }
}

export function findMismatches(totals: FlowTotal[], onchain: Map<string, bigint>): Mismatch[] {
  const out: Mismatch[] = [];
  for (const t of totals) {
    const expected = t.deposited - t.claimed;
    const actual = onchain.get(`${t.feeOwner}:${t.feeToken}`);
    if (actual === undefined || actual !== expected) out.push({ feeOwner: t.feeOwner, feeToken: t.feeToken, expected, onchain: actual ?? BigInt(-1) });
  }
  return out;
}

/** Requires the clanker_flows cursor == head (call right after indexClankerChain). */
export async function reconcileChain(client: IndexerClient, cfg: ClankerChainFeeConfig, store: FeeStore, head: bigint): Promise<{ checked: number }> {
  const totals = await store.sumFlows(cfg.chainId, head);
  const onchain = new Map<string, bigint>();
  for (const t of totals) {
    const v = (await client.readContract({ address: cfg.feeLocker as `0x${string}`, abi: FEE_LOCKER_READ_ABI, functionName: "availableFees",
      args: [t.feeOwner, t.feeToken], blockNumber: head })) as bigint;
    onchain.set(`${t.feeOwner}:${t.feeToken}`, v);
  }
  const bad = findMismatches(totals, onchain);
  for (const t of totals) {
    const m = bad.find((x) => x.feeOwner === t.feeOwner && x.feeToken === t.feeToken);
    await store.recordReconciliation({ chainId: cfg.chainId, headBlock: head, feeOwner: t.feeOwner, feeToken: t.feeToken,
      expected: t.deposited - t.claimed, onchain: onchain.get(`${t.feeOwner}:${t.feeToken}`) ?? BigInt(-1), ok: !m });
  }
  if (bad.length) throw new ReconciliationError(cfg.chainId, bad);
  return { checked: totals.length };
}
