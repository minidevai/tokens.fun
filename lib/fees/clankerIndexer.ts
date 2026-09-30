import { CLAIM_TOKENS, CLAIM_TOKENS_PERMISSIONED, ERC20_DECIMALS_ABI, LOCKER_READ_ABI, REWARD_RECIPIENT_UPDATED, STORE_TOKENS } from "./abi";
import { attributeReceipt, listClaims, type TokenRewardConfig } from "./attribution";
import { MINI_KNOWN_OWNERS, REORG_OVERLAP, type ClankerChainFeeConfig } from "./config";
import { chunkRanges, isTrackedToken, recipientsAt, roleFor } from "./recipients";
import type { FeeStore } from "./store";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "./types";

export interface IndexerClient {
  getBlockNumber(): Promise<bigint>;
  getLogs(args: { address: `0x${string}` | `0x${string}`[]; event: unknown; args?: Record<string, unknown>; fromBlock: bigint; toBlock: bigint }): Promise<Array<{ address: string; topics: readonly string[]; data: string; logIndex: number; transactionHash: string; blockNumber: bigint; args: Record<string, unknown> }>>;
  getTransactionReceipt(args: { hash: `0x${string}` }): Promise<{ logs: Array<{ address: string; topics: readonly string[]; data: string; logIndex: number }>; blockNumber: bigint }>;
  getBlock(args: { blockNumber: bigint }): Promise<{ timestamp: bigint }>;
  readContract(args: { address: `0x${string}`; abi: unknown; functionName: string; args?: unknown[]; blockNumber?: bigint }): Promise<unknown>;
}
export interface ClankerIndexResult { chainId: number; from: bigint | null; head: bigint; events: number; deposits: number; claims: number }
export class UnknownLockerError extends Error {}
export class UnattributedPlatformDepositError extends Error {}

const hex = (s: string) => s.toLowerCase() as `0x${string}`;

function startFrom(cursor: bigint | null, cfg: ClankerChainFeeConfig): bigint {
  if (cursor == null) return cfg.startBlock;
  const f = cursor + BigInt(1) - REORG_OVERLAP;
  return f < cfg.startBlock ? cfg.startBlock : f;
}

export async function indexClankerChain(client: IndexerClient, cfg: ClankerChainFeeConfig, store: FeeStore, platformAddress: string): Promise<ClankerIndexResult> {
  const platform = platformAddress.toLowerCase();
  const head = (await client.getBlockNumber()) - cfg.confirmations;
  const lockers = cfg.lockers.map(hex);

  // Phase A: recipient updates up to head (so recipientsAt can rewind correctly in Phase B).
  const fromA = startFrom(await store.getCursor(cfg.chainId, "clanker_recipients"), cfg);
  for (const [a, b] of chunkRanges(fromA, head, cfg.chunkSize)) {
    const logs = await client.getLogs({ address: lockers, event: REWARD_RECIPIENT_UPDATED, fromBlock: a, toBlock: b });
    const ups: RecipientUpdate[] = logs.map((l) => ({
      chainId: cfg.chainId, txHash: l.transactionHash, logIndex: l.logIndex, blockNumber: l.blockNumber, locker: l.address.toLowerCase(),
      tokenAddress: String(l.args.token).toLowerCase(), rewardIndex: Number(l.args.rewardIndex),
      oldRecipient: String(l.args.oldRecipient).toLowerCase(), newRecipient: String(l.args.newRecipient).toLowerCase(),
    }));
    if (ups.length) await store.insertRecipientUpdates(ups);
    await store.setCursor(cfg.chainId, "clanker_recipients", b);
  }

  // Phase B: flows + attribution.
  const owners = Array.from(new Set([platform, ...(cfg.chainId === 8453 ? MINI_KNOWN_OWNERS : []), ...(await store.getKnownOwnerSet(cfg.chainId))].map((o) => o.toLowerCase())));
  const fromB = startFrom(await store.getCursor(cfg.chainId, "clanker_flows"), cfg);
  const currentRewards = new Map<string, { recipients: string[]; currency0: string }>();
  const blockTimes = new Map<bigint, Date>();
  let events = 0, deposits = 0, claims = 0;

  const rewardsFor = async (locker: string, token: string) => {
    const key = `${locker}:${token}`;
    if (!currentRewards.has(key)) {
      const r = (await client.readContract({ address: hex(locker), abi: LOCKER_READ_ABI, functionName: "tokenRewards", args: [hex(token)], blockNumber: head })) as { rewardRecipients: string[]; poolKey: { currency0: string } };
      currentRewards.set(key, { recipients: r.rewardRecipients.map((x) => x.toLowerCase()), currency0: r.poolKey.currency0.toLowerCase() });
    }
    return currentRewards.get(key)!;
  };
  const decimalsOf = async (token: string) => {
    const cached = await store.getDecimals(cfg.chainId, token);
    if (cached != null) return cached;
    const d = Number(await client.readContract({ address: hex(token), abi: ERC20_DECIMALS_ABI, functionName: "decimals" }));
    await store.setDecimals(cfg.chainId, token, d);
    return d;
  };
  const timeOf = async (block: bigint) => {
    if (!blockTimes.has(block)) blockTimes.set(block, new Date(Number((await client.getBlock({ blockNumber: block })).timestamp) * 1000));
    return blockTimes.get(block)!;
  };

  for (const [a, b] of chunkRanges(fromB, head, cfg.chunkSize)) {
    const feeLocker = hex(cfg.feeLocker);
    const [dep, clm, clmP] = await Promise.all([
      client.getLogs({ address: feeLocker, event: STORE_TOKENS, args: { feeOwner: owners }, fromBlock: a, toBlock: b }),
      client.getLogs({ address: feeLocker, event: CLAIM_TOKENS, args: { feeOwner: owners }, fromBlock: a, toBlock: b }),
      client.getLogs({ address: feeLocker, event: CLAIM_TOKENS_PERMISSIONED, args: { feeOwner: owners }, fromBlock: a, toBlock: b }),
    ]);
    const flows: FlowRow[] = [
      ...dep.map((l) => ({ chainId: cfg.chainId, txHash: l.transactionHash, logIndex: l.logIndex, blockNumber: l.blockNumber, kind: "deposit" as const,
        sender: String(l.args.sender).toLowerCase(), feeOwner: String(l.args.feeOwner).toLowerCase(), feeToken: String(l.args.token).toLowerCase(), amountRaw: l.args.amount as bigint })),
      ...[...clm, ...clmP].map((l) => ({ chainId: cfg.chainId, txHash: l.transactionHash, logIndex: l.logIndex, blockNumber: l.blockNumber, kind: "claim" as const,
        sender: null, feeOwner: String(l.args.feeOwner).toLowerCase(), feeToken: String(l.args.token).toLowerCase(), amountRaw: l.args.amountClaimed as bigint })),
    ];
    deposits += dep.length; claims += clm.length + clmP.length;

    const unknown = dep.find((l) => String(l.args.feeOwner).toLowerCase() === platform && !cfg.lockers.includes(String(l.args.sender).toLowerCase()));
    if (unknown) throw new UnknownLockerError(`chain ${cfg.chainId}: deposit to platform from unknown locker ${String(unknown.args.sender)} in ${unknown.transactionHash}`);

    const rows: FeeEventRow[] = [];
    for (const txHash of Array.from(new Set(dep.map((l) => l.transactionHash)))) {
      const receipt = await client.getTransactionReceipt({ hash: hex(txHash) });
      const configs = new Map<number, TokenRewardConfig | null>();
      for (const c of listClaims(receipt.logs, cfg.lockers)) {
        const cur = await rewardsFor(c.locker, c.token);
        const recips = recipientsAt(cur.recipients, await store.getRecipientUpdates(cfg.chainId, c.token), receipt.blockNumber, c.logIndex);
        configs.set(c.logIndex, isTrackedToken(c.token, recips, platform) ? { recipients: recips, currency0: cur.currency0 } : null);
      }
      const { deposits: attributed, leftoverDeposits } = attributeReceipt(receipt.logs, { feeLocker: cfg.feeLocker, lockers: cfg.lockers, configFor: (c) => configs.get(c.logIndex) ?? null });
      const lost = leftoverDeposits.find((l) => `0x${l.topics[2].slice(26)}`.toLowerCase() === platform);
      if (lost) throw new UnattributedPlatformDepositError(`chain ${cfg.chainId}: platform deposit at log ${lost.logIndex} in ${txHash} has no ClaimedRewards from its locker`);
      for (const d of attributed) {
        const role = roleFor(d.token, d.slot);
        if (!role) continue;
        rows.push({
          chainId: cfg.chainId, txHash, logIndex: d.logIndex, leg: 0, blockNumber: receipt.blockNumber, blockTime: await timeOf(receipt.blockNumber),
          tokenAddress: d.token, protocol: "clanker", source: "clanker_feelocker", role, slotIndex: d.slot,
          recipient: d.feeOwner, feeToken: d.feeToken, amountRaw: d.amount, decimals: await decimalsOf(d.feeToken),
        });
      }
    }
    if (flows.length) await store.insertFlows(flows);
    if (rows.length) await store.insertFeeEvents(rows);
    events += rows.length;
    await store.setCursor(cfg.chainId, "clanker_flows", b);
  }
  return { chainId: cfg.chainId, from: fromB <= head ? fromB : null, head, events, deposits, claims };
}
