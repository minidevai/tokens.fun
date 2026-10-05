import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { indexClankerChain, PlatformSlotMovedError, UnknownLockerError, UnattributedPlatformDepositError, type IndexerClient } from "../clankerIndexer";
import type { FeeStore, FlowTotal } from "../store";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "../types";
import { getClankerFeeChain } from "../config";
import { CLAIMED_REWARDS, REWARD_RECIPIENT_UPDATED, STORE_TOKENS } from "../abi";
import { listClaims } from "../attribution";
import { encodeAbiParameters, encodeEventTopics, type AbiEvent } from "viem";
import launch from "./fixtures/base-launch.json";

/** Minimal event-log encoder (viem has no combined encodeEventLog): topics via encodeEventTopics,
 * data from the non-indexed params in ABI order via encodeAbiParameters. */
function encodeLog(abiItem: AbiEvent, args: Record<string, unknown>): { topics: string[]; data: string } {
  const topics = encodeEventTopics({ abi: [abiItem], eventName: abiItem.name, args } as never) as string[];
  const dataParams = abiItem.inputs.filter((i) => !("indexed" in i && i.indexed));
  const data = encodeAbiParameters(dataParams, dataParams.map((p) => args[p.name as string]));
  return { topics, data };
}

const PLATFORM = "0xc8a889577446153e28d42254b75238ae31ec7d57";
const TX = "0x979001c616c6619864f486fedb684f11dd33d4fb77bef48856b3f4acac86d645";

function memStore(knownTokens: string[] = [], tokenSources: Record<string, string> = {}): FeeStore & { events: FeeEventRow[]; flows: FlowRow[]; cursors: Map<string, bigint> } {
  const events = new Map<string, FeeEventRow>(); const flows = new Map<string, FlowRow>(); const cursors = new Map<string, bigint>();
  const updates: RecipientUpdate[] = [];
  const sources = new Map(Object.entries(tokenSources).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    get events() { return [...events.values()]; }, get flows() { return [...flows.values()]; }, cursors,
    async getCursor(c, s) { return cursors.get(`${c}:${s}`) ?? null; },
    async setCursor(c, s, b) { cursors.set(`${c}:${s}`, b); },
    async insertRecipientUpdates(r) { updates.push(...r); },
    async getRecipientUpdates(c, t) { return updates.filter((u) => u.chainId === c && u.tokenAddress === t); },
    async getKnownOwnerSet() { return []; },
    async insertFlows(r) { r.forEach((f) => flows.set(`${f.chainId}:${f.txHash}:${f.logIndex}`, f)); },
    async sumFlows(): Promise<FlowTotal[]> { return []; },
    async insertFeeEvents(r) { r.forEach((e) => { const k = `${e.chainId}:${e.txHash}:${e.logIndex}:${e.leg}`; if (!events.has(k)) events.set(k, e); }); },
    async getDecimals() { return 18; }, async setDecimals() {},
    async recordReconciliation() {}, async listUnpricedKeys() { return []; }, async getPrice() { return undefined; },
    async upsertPrice() {}, async applyPrices() { return 0; }, async refreshTokenFeeCache() { return 0; },
    async listClankerLockers() { return []; },
    async isKnownToken(_c, t) { return knownTokens.includes(t.toLowerCase()); },
    async getTokenSource(_c, t) { return sources.get(t.toLowerCase()) ?? null; },
  };
}

type RecipientLog = { token: string; rewardIndex: number; oldRecipient: string; newRecipient: string };
function fakeClient(opts: { rewards: Record<string, { recipients: string[]; currency0: string }>; logs: typeof launch.logs; block: bigint; receiptLogs?: typeof launch.logs; reads?: Array<{ functionName: string; blockNumber?: bigint }>; recipientLogs?: RecipientLog[] }): IndexerClient {
  const storeLogs = opts.logs.filter((l) => l.topics[0] === "0xadf5da7301d0edbace5767201c524369b56f4040e2eafc873897493fc466e35d");
  return {
    async getBlockNumber() { return opts.block + BigInt(100); },
    async getLogs({ event, fromBlock, toBlock }) {
      if (event === REWARD_RECIPIENT_UPDATED && opts.block >= fromBlock && opts.block <= toBlock) {
        return (opts.recipientLogs ?? []).map((args, i) => ({ address: "0xffa37784d619f228d8b379d287a4d7282e500762", topics: [], data: "0x",
          logIndex: i, transactionHash: "0xfeed", blockNumber: opts.block, args }));
      }
      if (event !== STORE_TOKENS || opts.block < fromBlock || opts.block > toBlock) return [];
      return storeLogs.map((l) => ({ ...l, transactionHash: TX, blockNumber: opts.block, args: {
        sender: "0x" + l.topics[1].slice(26), feeOwner: "0x" + l.topics[2].slice(26), token: "0x" + l.topics[3].slice(26),
        amount: BigInt("0x" + l.data.slice(66, 130)) } }));
    },
    async getTransactionReceipt() { return { logs: opts.receiptLogs ?? opts.logs, blockNumber: opts.block }; },
    async getBlock() { return { timestamp: BigInt(1_780_000_000) }; },
    async readContract({ functionName, args, blockNumber }) {
      opts.reads?.push({ functionName, blockNumber });
      if (functionName === "tokenRewards") {
        const r = opts.rewards[(args![0] as string).toLowerCase()];
        return { rewardRecipients: r.recipients, poolKey: { currency0: r.currency0 } };
      }
      if (functionName === "decimals") return 18;
      throw new Error("unexpected read " + functionName);
    },
  };
}

describe("indexClankerChain", () => {
  const cfg = { ...getClankerFeeChain(8453), startBlock: BigInt(49314000), chunkSize: BigInt(10000), confirmations: BigInt(0) };
  const block = BigInt(49314349);

  it("writes platform/creator/mini_buyback events for a tracked token", async () => {
    const store = memStore();
    const res = await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfg, store, [PLATFORM]);
    expect(res.events).toBe(6);
    expect(store.events.map((e) => e.role)).toEqual(["platform", "creator", "mini_buyback", "platform", "creator", "mini_buyback"]);
    const platformWei = store.events.filter((e) => e.role === "platform").reduce((s, e) => s + e.amountRaw, BigInt(0));
    expect(platformWei).toBe(BigInt("7600398108118470"));
    expect(store.events.every((e) => e.protocol === "clanker" && e.source === "clanker_feelocker")).toBe(true);
  });

  it("is idempotent across a re-run over the same range", async () => {
    const store = memStore();
    const client = fakeClient({ rewards: launch.rewards, logs: launch.logs, block });
    await indexClankerChain(client, cfg, store, [PLATFORM]);
    store.cursors.clear();
    await indexClankerChain(client, cfg, store, [PLATFORM]);
    expect(store.events.length).toBe(6);
  });

  it("ignores tokens whose slot 0 is not the platform wallet", async () => {
    const store = memStore();
    const token = Object.keys(launch.rewards)[0];
    const rewards = { [token]: { ...launch.rewards[token as keyof typeof launch.rewards], recipients: ["0x0000000000000000000000000000000000000001", ...launch.rewards[token as keyof typeof launch.rewards].recipients.slice(1)] } };
    const res = await indexClankerChain(fakeClient({ rewards, logs: launch.logs, block }), cfg, store, [PLATFORM]);
    expect(res.events).toBe(0);
  });

  it("fails loudly on a deposit to the platform wallet from an unknown locker", async () => {
    const store = memStore();
    const cfgNoLockers = { ...cfg, lockers: ["0x0000000000000000000000000000000000000abc"] };
    await expect(indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfgNoLockers, store, [PLATFORM])).rejects.toThrow(UnknownLockerError);
    // The guard checks set membership, not just the primary wallet.
    await expect(indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfgNoLockers, memStore(), ["0x" + "11".repeat(20), PLATFORM])).rejects.toThrow(UnknownLockerError);
  });

  it("reads tokenRewards at head so later recipient updates can be rewound", async () => {
    const reads: Array<{ functionName: string; blockNumber?: bigint }> = [];
    await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block, reads }), cfg, memStore(), [PLATFORM]);
    const rewardReads = reads.filter((r) => r.functionName === "tokenRewards");
    expect(rewardReads.length).toBeGreaterThan(0);
    expect(rewardReads.every((r) => r.blockNumber === block + BigInt(100))).toBe(true);
  });

  it("normalises a checksummed platform address", async () => {
    const res = await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfg, memStore(), ["0xc8A889577446153e28D42254B75238Ae31EC7D57"]);
    expect(res.events).toBe(6);
  });

  it("fails loudly when a platform deposit has no ClaimedRewards in the receipt", async () => {
    const claimIdx = new Set(listClaims(launch.logs, cfg.lockers).map((c) => c.logIndex));
    const receiptLogs = launch.logs.filter((l) => !claimIdx.has(l.logIndex));
    await expect(indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block, receiptLogs }), cfg, memStore(), [PLATFORM])).rejects.toThrow(UnattributedPlatformDepositError);
  });

  const NEXT = "0x1111111111111111111111111111111111111111";

  it("still tracks when the platform set contains a second (rotated-in) wallet", async () => {
    const res = await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfg, memStore(), [NEXT, PLATFORM]);
    expect(res.events).toBe(6);
  });

  it("throws PlatformSlotMovedError, without advancing the cursor, when one of our tokens' slot 0 moves off the platform set", async () => {
    const store = memStore(["0x" + "cd".repeat(20)]);
    const recipientLogs = [{ token: "0x" + "cd".repeat(20), rewardIndex: 0, oldRecipient: PLATFORM, newRecipient: NEXT }];
    const client = fakeClient({ rewards: launch.rewards, logs: launch.logs, block, recipientLogs });
    await expect(indexClankerChain(client, cfg, store, [PLATFORM])).rejects.toThrow(PlatformSlotMovedError);
    await expect(indexClankerChain(client, cfg, store, [PLATFORM])).rejects.toThrow(new RegExp(NEXT)); // persistent
    await expect(indexClankerChain(client, cfg, store, [PLATFORM])).rejects.toThrow(/Verify this token is ours .*before adding it to PLATFORM_WALLETS_EXTRA/);
    expect(store.cursors.get(`${cfg.chainId}:clanker_recipients`)).toBeUndefined();
    // Once a human adds the new wallet to PLATFORM_WALLETS_EXTRA the run proceeds.
    await expect(indexClankerChain(client, cfg, store, [PLATFORM, NEXT])).resolves.toMatchObject({ events: 6 });
  });

  it("only warns, and advances the cursor, when a token we did not deploy moves slot 0 off the platform set", async () => {
    const store = memStore(); // outsider token: deployed elsewhere with our wallet in slot 0
    const outsider = "0x" + "ee".repeat(20);
    const recipientLogs = [{ token: outsider, rewardIndex: 0, oldRecipient: PLATFORM, newRecipient: NEXT }];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const res = await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block, recipientLogs }), cfg, store, [PLATFORM]);
      expect(res.events).toBe(6);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(new RegExp(`${cfg.chainId}.*${outsider}.*0xfeed.*${NEXT}`));
      expect(store.cursors.get(`${cfg.chainId}:clanker_recipients`)).toBe(block + BigInt(100));
    } finally {
      warn.mockRestore();
    }
  });

  it("does not flag slot-0 moves of non-platform tokens or non-zero slots", async () => {
    const recipientLogs = [
      { token: "0x" + "cd".repeat(20), rewardIndex: 0, oldRecipient: "0x" + "22".repeat(20), newRecipient: NEXT },
      { token: "0x" + "cd".repeat(20), rewardIndex: 1, oldRecipient: PLATFORM, newRecipient: NEXT },
    ];
    const res = await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block, recipientLogs }), cfg, memStore(), [PLATFORM]);
    expect(res.events).toBe(6);
  });
});

// v2.5: EarnKit coins get a 4-way split (Safe/creator/MINI buyback/builder bonus) instead of the
// 3-way platform/creator/MINI split. Before this fix the revenue indexer ignored them outright —
// the Safe is not in `platformWallets()`, so isTrackedToken's slot-0 check always failed.
describe("indexClankerChain — EarnKit (v2.5 4-slot split)", () => {
  const cfg = { ...getClankerFeeChain(8453), startBlock: BigInt(49314000), chunkSize: BigInt(10000), confirmations: BigInt(0) };
  const block = BigInt(49314349);

  const SAFE = "0x" + "55".repeat(20);
  const EK_CREATOR = "0x" + "66".repeat(20);
  const MINI_BUYBACK = "0x" + "77".repeat(20);
  const BONUS = "0x" + "88".repeat(20);
  const EK_COIN = "0x" + "99".repeat(20);
  const WETH = "0x4200000000000000000000000000000000000006";
  const RECIPIENTS = [SAFE, EK_CREATOR, MINI_BUYBACK, BONUS];
  const AMOUNTS = [BigInt(3000), BigInt(4000), BigInt(1000), BigInt(2000)];

  /** A minimal StoreTokens-per-recipient + one ClaimedRewards receipt for a 4-slot EarnKit coin. */
  function earnkitLogs(cfg2: ReturnType<typeof getClankerFeeChain>) {
    const locker = cfg2.lockers[0] as `0x${string}`;
    const stores = RECIPIENTS.map((feeOwner, i) => ({
      ...encodeLog(STORE_TOKENS, { sender: locker, feeOwner: feeOwner as `0x${string}`, token: WETH as `0x${string}`, balance: BigInt(0), amount: AMOUNTS[i] }),
      address: cfg2.feeLocker,
      logIndex: i,
    }));
    const claim = {
      ...encodeLog(CLAIMED_REWARDS, { token: EK_COIN as `0x${string}`, amount0: BigInt(10000), amount1: BigInt(0), rewards0: AMOUNTS, rewards1: [BigInt(0), BigInt(0), BigInt(0), BigInt(0)] }),
      address: locker,
      logIndex: 4,
    };
    return [...stores, claim];
  }

  it("tracks an EarnKit 4-slot coin: slot 0 (Safe) is platform, slot 3 is builder_bonus", async () => {
    const store = memStore([], { [EK_COIN]: "earnkit" });
    const rewards = { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } };
    const client = fakeClient({ rewards, logs: earnkitLogs(cfg), block });

    const res = await indexClankerChain(client, cfg, store, [PLATFORM], SAFE);

    expect(res.events).toBe(4);
    const byRole = new Map(store.events.map((e) => [e.role, e]));
    expect([...byRole.keys()].sort()).toEqual(["builder_bonus", "creator", "mini_buyback", "platform"]);
    expect(byRole.get("platform")?.recipient).toBe(SAFE); // slot 0 counts as platform revenue
    expect(byRole.get("builder_bonus")?.recipient).toBe(BONUS);
    expect(byRole.get("builder_bonus")?.amountRaw).toBe(BigInt(2000));
    // Revenue (role 'platform') is exactly the Safe's slot 0, once; the bonus wallet's 20% is its
    // own role (counted in gross only: ledger.pglite.test.ts), never 'platform' or 'mini_buyback'.
    const platformRows = store.events.filter((e) => e.role === "platform");
    expect(platformRows.map((e) => [e.recipient, e.slotIndex, e.amountRaw])).toEqual([[SAFE, 0, BigInt(3000)]]);
    expect(store.events.filter((e) => e.recipient === BONUS).map((e) => e.role)).toEqual(["builder_bonus"]);
    // The Safe's deposit flow is recorded too (reconciliation reads fee_locker_flows via sumFlows,
    // which depends on the Safe being in the owners set the indexer fetches logs for).
    expect(store.flows.some((f) => f.feeOwner === SAFE)).toBe(true);
  });

  it("does NOT track the Safe's slot 0 for a token whose source isn't 'earnkit' (defense in depth)", async () => {
    // Same on-chain shape (Safe in slot 0 of a 4-slot token), but deployed_tokens.source disagrees —
    // e.g. the shared locker reused, or a stale/incorrect DB row. Must not be counted as ours.
    const store = memStore([], { [EK_COIN]: "api" });
    const rewards = { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } };
    const client = fakeClient({ rewards, logs: earnkitLogs(cfg), block });

    const res = await indexClankerChain(client, cfg, store, [PLATFORM], SAFE);

    expect(res.events).toBe(0);
  });

  it("does not track an EarnKit coin when EARNKIT_SAFE isn't passed to the indexer", async () => {
    const store = memStore([], { [EK_COIN]: "earnkit" });
    const rewards = { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } };
    const client = fakeClient({ rewards, logs: earnkitLogs(cfg), block });

    const res = await indexClankerChain(client, cfg, store, [PLATFORM]); // no earnkitSafe arg

    expect(res.events).toBe(0);
  });

  it("M7: the guards watch the Safe: an unattributed Safe deposit and a Safe deposit from an unknown locker fail loudly", async () => {
    const logs = earnkitLogs(cfg);
    // The ClaimedRewards is missing: the Safe's deposit can't be attributed to a coin.
    const noClaim = logs.filter((l) => l.logIndex !== 4);
    await expect(
      indexClankerChain(fakeClient({ rewards: {}, logs: noClaim, block }), cfg, memStore([], { [EK_COIN]: "earnkit" }), [PLATFORM], SAFE),
    ).rejects.toThrow(UnattributedPlatformDepositError);
    // A deposit to the Safe from an address that isn't a known locker.
    const cfgNoLockers = { ...cfg, lockers: ["0x0000000000000000000000000000000000000abc"] };
    await expect(
      indexClankerChain(fakeClient({ rewards: { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } }, logs, block }), cfgNoLockers, memStore([], { [EK_COIN]: "earnkit" }), [PLATFORM], SAFE),
    ).rejects.toThrow(UnknownLockerError);
  });

  it("M7: one of our EarnKit coins moving slot 0 off the Safe halts the chain", async () => {
    const store = memStore([EK_COIN], { [EK_COIN]: "earnkit" });
    const recipientLogs = [{ token: EK_COIN, rewardIndex: 0, oldRecipient: SAFE, newRecipient: "0x" + "ee".repeat(20) }];
    await expect(
      indexClankerChain(fakeClient({ rewards: { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } }, logs: earnkitLogs(cfg), block, recipientLogs }), cfg, store, [PLATFORM], SAFE),
    ).rejects.toThrow(PlatformSlotMovedError);
    // Without EARNKIT_SAFE configured, the same move isn't ours to judge.
    await expect(
      indexClankerChain(fakeClient({ rewards: { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } }, logs: earnkitLogs(cfg), block, recipientLogs }), cfg, memStore([EK_COIN], { [EK_COIN]: "earnkit" }), [PLATFORM]),
    ).resolves.toBeTruthy();
  });

  it("a mix of an ordinary 3-slot platform token and an EarnKit 4-slot token both reconcile cleanly", async () => {
    // Two independent runs (the fixtures can't share one synthetic transactionHash) proving neither
    // token kind regresses the other: the ordinary launch still tracks via `platforms`, the EarnKit
    // coin via `earnkitSafe` — both end up as flows reconcileChain can read through sumFlows.
    const ordinary = memStore();
    await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfg, ordinary, [PLATFORM], SAFE);
    expect(ordinary.events.map((e) => e.role).sort()).toEqual(["creator", "creator", "mini_buyback", "mini_buyback", "platform", "platform"]);
    expect(ordinary.flows.some((f) => f.feeOwner === PLATFORM)).toBe(true);

    const earnkit = memStore([], { [EK_COIN]: "earnkit" });
    await indexClankerChain(fakeClient({ rewards: { [EK_COIN]: { recipients: RECIPIENTS, currency0: WETH } }, logs: earnkitLogs(cfg), block }), cfg, earnkit, [PLATFORM], SAFE);
    expect(earnkit.events.map((e) => e.role).sort()).toEqual(["builder_bonus", "creator", "mini_buyback", "platform"]);
    expect(earnkit.flows.some((f) => f.feeOwner === SAFE)).toBe(true);
  });
});
