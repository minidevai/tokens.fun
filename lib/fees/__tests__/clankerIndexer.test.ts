import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { indexClankerChain, PlatformSlotMovedError, UnknownLockerError, UnattributedPlatformDepositError, type IndexerClient } from "../clankerIndexer";
import type { FeeStore, FlowTotal } from "../store";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "../types";
import { getClankerFeeChain } from "../config";
import { REWARD_RECIPIENT_UPDATED, STORE_TOKENS } from "../abi";
import { listClaims } from "../attribution";
import launch from "./fixtures/base-launch.json";

const PLATFORM = "0xc8a889577446153e28d42254b75238ae31ec7d57";
const TX = "0x979001c616c6619864f486fedb684f11dd33d4fb77bef48856b3f4acac86d645";

function memStore(knownTokens: string[] = []): FeeStore & { events: FeeEventRow[]; flows: FlowRow[]; cursors: Map<string, bigint> } {
  const events = new Map<string, FeeEventRow>(); const flows = new Map<string, FlowRow>(); const cursors = new Map<string, bigint>();
  const updates: RecipientUpdate[] = [];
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
