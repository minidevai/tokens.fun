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
/**
 * One of OUR tokens (in deployed_tokens) had slot 0 moved from a platform wallet to an address outside the platform set.
 * Thrown before the recipients cursor advances, so it repeats every run until a human either adds
 * the new wallet to PLATFORM_WALLETS_EXTRA (a planned rotation) or investigates (an unexpected move).
 */
export class PlatformSlotMovedError extends Error {
  constructor(public chainId: number, public token: string, public txHash: string, public newRecipient: string) {
    super(`chain ${chainId}: platform slot 0 of ${token} moved to ${newRecipient} in ${txHash}. ` +
      "Verify this token is ours (tokens.fun deployed_tokens) and that the new recipient is a wallet we control before adding it to PLATFORM_WALLETS_EXTRA.");
  }
}

const hex = (s: string) => s.toLowerCase() as `0x${string}`;

function startFrom(cursor: bigint | null, cfg: ClankerChainFeeConfig): bigint {
  if (cursor == null) return cfg.startBlock;
  const f = cursor + BigInt(1) - REORG_OVERLAP;
  return f < cfg.startBlock ? cfg.startBlock : f;
}

export async function indexClankerChain(
  client: IndexerClient,
  cfg: ClankerChainFeeConfig,
  store: FeeStore,
  platformAddresses: string[],
  earnkitSafe?: string | null,
): Promise<ClankerIndexResult> {
  const platforms = new Set(platformAddresses.map((p) => p.toLowerCase()));
  const safe = earnkitSafe ? earnkitSafe.toLowerCase() : null;
  // The guards below (slot 0 moved, deposit from an unknown locker, unattributed deposit) watch
  // EarnKit's Safe too: it is slot 0 (platform revenue) of every EarnKit coin.
  const guarded = (owner: string) => platforms.has(owner) || owner === safe;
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
    // The lockers are shared by every Clanker token, so anyone can deploy a token with our wallet in
    // slot 0 and then move it. Only our own tokens may halt the chain; outsiders are just logged.
    for (const u of ups) {
      if (u.rewardIndex !== 0 || !guarded(u.oldRecipient) || guarded(u.newRecipient)) continue;
      if (await store.isKnownToken(cfg.chainId, u.tokenAddress)) throw new PlatformSlotMovedError(cfg.chainId, u.tokenAddress, u.txHash, u.newRecipient);
      console.warn(`[fees] chain ${cfg.chainId}: non-tokens.fun token ${u.tokenAddress} (tx ${u.txHash}) moved slot 0 off the platform wallet to ${u.newRecipient}; ignored`);
    }
    await store.setCursor(cfg.chainId, "clanker_recipients", b);
  }

  // Phase B: flows + attribution.
  // EarnKit's Safe is included here (not in `platforms`) so its StoreTokens/ClaimTokens logs are
  // fetched and its balance gets reconciled too — but whether a given deposit is actually TRACKED
  // (counted into fee_events/the revenue views) still depends on that specific token's source,
  // checked per-claim below via isTrackedToken's earnkitSafe param.
  const owners = Array.from(new Set([...platforms, ...(earnkitSafe ? [earnkitSafe] : []), ...(cfg.chainId === 8453 ? MINI_KNOWN_OWNERS : []), ...(await store.getKnownOwnerSet(cfg.chainId))].map((o) => o.toLowerCase())));
  const fromB = startFrom(await store.getCursor(cfg.chainId, "clanker_flows"), cfg);
  const currentRewards = new Map<string, { recipients: string[]; currency0: string }>();
  const blockTimes = new Map<bigint, Date>();
  const tokenSources = new Map<string, string | null>();
  const sourceOf = async (token: string) => {
    if (!tokenSources.has(token)) tokenSources.set(token, await store.getTokenSource(cfg.chainId, token));
    return tokenSources.get(token) ?? null;
  };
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

    const unknown = dep.find((l) => guarded(String(l.args.feeOwner).toLowerCase()) && !cfg.lockers.includes(String(l.args.sender).toLowerCase()));
    if (unknown) throw new UnknownLockerError(`chain ${cfg.chainId}: deposit to platform from unknown locker ${String(unknown.args.sender)} in ${unknown.transactionHash}`);

    const rows: FeeEventRow[] = [];
    for (const txHash of Array.from(new Set(dep.map((l) => l.transactionHash)))) {
      const receipt = await client.getTransactionReceipt({ hash: hex(txHash) });
      const configs = new Map<number, TokenRewardConfig | null>();
      for (const c of listClaims(receipt.logs, cfg.lockers)) {
        const cur = await rewardsFor(c.locker, c.token);
        const recips = recipientsAt(cur.recipients, await store.getRecipientUpdates(cfg.chainId, c.token), receipt.blockNumber, c.logIndex);
        const isEarnKit = (await sourceOf(c.token)) === "earnkit";
        const tracked = isTrackedToken(c.token, recips, platforms, isEarnKit ? earnkitSafe : null);
        configs.set(c.logIndex, tracked ? { recipients: recips, currency0: cur.currency0, earnkitBonusSlot: isEarnKit && recips.length === 4 } : null);
      }
      const { deposits: attributed, leftoverDeposits } = attributeReceipt(receipt.logs, { feeLocker: cfg.feeLocker, lockers: cfg.lockers, configFor: (c) => configs.get(c.logIndex) ?? null });
      const lost = leftoverDeposits.find((l) => guarded(`0x${l.topics[2].slice(26)}`.toLowerCase()));
      if (lost) throw new UnattributedPlatformDepositError(`chain ${cfg.chainId}: platform deposit at log ${lost.logIndex} in ${txHash} has no ClaimedRewards from its locker`);
      for (const d of attributed) {
        const role = roleFor(d.token, d.slot, configs.get(d.claimLogIndex)?.earnkitBonusSlot);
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
