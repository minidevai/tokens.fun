// Executes every SQL statement of the fee ledger (migrations 0022 + 0023, store.ts, read.ts)
// against real Postgres (PGlite, in-process). No network, no production DB.
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { sql } from "drizzle-orm";
import type { drizzle } from "drizzle-orm/pglite";

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db", async () => {
  const { PGlite: P } = await import("@electric-sql/pglite");
  const { drizzle: d } = await import("drizzle-orm/pglite");
  holder.db = d(new P());
  return { db: holder.db };
});

import { createDbFeeStore } from "../store";
import { getPlatformRevenue, getReferrerEarnings } from "../read";
import { MINI_TOKEN } from "../config";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "../types";

type TestDb = ReturnType<typeof drizzle>;
const testDb = () => holder.db as TestDb;
const q = async (s: ReturnType<typeof sql>) => (await testDb().execute(s)).rows as Record<string, unknown>[];

// target is ES2017: no bigint literals or ** on bigint
const pow = (b: number, e: number) => { let r = BigInt(1); for (let i = 0; i < e; i++) r *= BigInt(b); return r; };

const CHAIN = 8453;
const a = (c: string) => `0x${c.repeat(40)}`;
const T1 = a("a"), T2 = a("b"), WETH = a("c"), USDC = a("d"), UNPRICED = a("e");
const REF = "0x" + "AbCd".repeat(10); // mixed case on purpose
const OWNER1 = a("1"), OWNER2 = a("2"), OWNER3 = a("3");
const LOCKER = a("9");

const ts = (s: string) => new Date(s);
const ev = (o: Partial<FeeEventRow> & Pick<FeeEventRow, "logIndex" | "role" | "blockTime" | "amountRaw">): FeeEventRow => ({
  chainId: CHAIN, txHash: "0x" + "0".repeat(63) + "1", leg: 0, blockNumber: BigInt("100"), tokenAddress: T1,
  protocol: "clanker", source: "clanker_feelocker", slotIndex: 0, recipient: a("7"), feeToken: WETH, decimals: 18, ...o,
});

const D1_LATE = ts("2026-09-01T23:59:59Z");
const D2_EARLY = ts("2026-09-02T00:00:01Z");

const events: FeeEventRow[] = [
  ev({ logIndex: 1, role: "platform", blockTime: D1_LATE, amountRaw: BigInt("1000000000000000000") }),
  ev({ logIndex: 2, role: "platform", blockTime: D2_EARLY, amountRaw: BigInt("2000000000000000000") }),
  ev({ logIndex: 3, role: "creator", blockTime: D1_LATE, amountRaw: BigInt("500000000000000000") }),
  ev({ logIndex: 3, leg: 1, role: "mini_buyback", blockTime: D1_LATE, amountRaw: BigInt("250000000000000000") }),
  ev({ logIndex: 4, role: "referrer", blockTime: D1_LATE, amountRaw: BigInt("100000000000000000"), recipient: REF, tokenAddress: T1.toUpperCase().replace("0X", "0x") }),
  ev({ logIndex: 5, role: "platform", blockTime: D1_LATE, amountRaw: BigInt("9000000000000000000"), tokenAddress: MINI_TOKEN }),
  ev({ logIndex: 6, role: "mini_owner", blockTime: D1_LATE, amountRaw: BigInt("3000000"), feeToken: USDC, decimals: 6, tokenAddress: null, source: "rehype_hook" }),
  ev({ logIndex: 7, role: "platform", blockTime: D1_LATE, amountRaw: BigInt("777"), feeToken: UNPRICED, tokenAddress: T2 }),
  ev({ logIndex: 8, role: "platform", blockTime: D2_EARLY, amountRaw: BigInt("4000000"), feeToken: USDC, decimals: 6, tokenAddress: T2, protocol: "doppler", source: "doppler_collect" }),
];

const count = async (t: string) => Number((await q(sql.raw(`SELECT COUNT(*)::int AS n FROM ${t}`)))[0].n);
const store = () => createDbFeeStore();

beforeAll(async () => {
  const d = testDb();
  await d.execute(sql`CREATE TABLE deployed_tokens (
    token_address varchar(42), chain_id integer, protocol varchar(20), locker varchar(42), symbol text)`);
  // exec each migration verbatim, statement by statement (same split as scripts/run-migration-00NN.mjs)
  for (const name of ["0022_fee_events.sql", "0023_gross_fees_include_builder_bonus.sql"]) {
    const file = readFileSync(join(__dirname, "../../../db/migrations/", name), "utf8");
    const stmts = file.split(/;\s*\n/).map((s) => s.replace(/--.*$/gm, "").trim()).filter(Boolean);
    for (const s of stmts) await d.execute(sql.raw(s));
    // run it a second time: every migration must be idempotent
    for (const s of stmts) await d.execute(sql.raw(s));
  }
});

describe("fee ledger on real Postgres (PGlite)", () => {
  it("insertFeeEvents is idempotent on (chain, tx, log_index, leg)", async () => {
    await store().insertFeeEvents(events);
    expect(await count("fee_events")).toBe(events.length);
    await store().insertFeeEvents(events);
    expect(await count("fee_events")).toBe(events.length);
    // leg is part of the key: (log 3, leg 0) and (log 3, leg 1) coexist
    const r = await q(sql`SELECT leg FROM fee_events WHERE log_index = 3 ORDER BY leg`);
    expect(r.map((x) => Number(x.leg))).toEqual([0, 1]);
    // values normalised to lowercase
    const ref = await q(sql`SELECT recipient, token_address FROM fee_events WHERE log_index = 4`);
    expect(ref[0].recipient).toBe(REF.toLowerCase());
    expect(ref[0].token_address).toBe(T1);
  });

  it("insertFlows + sumFlows keep bigints exact above 2^53 and honour upToBlock", async () => {
    const big = pow(2, 60) + BigInt("12345");
    const flow = (o: Partial<FlowRow> & Pick<FlowRow, "logIndex" | "blockNumber" | "kind" | "amountRaw">): FlowRow => ({
      chainId: CHAIN, txHash: "0x" + "f".repeat(64), sender: a("5"), feeOwner: OWNER1.toUpperCase().replace("0X", "0x"), feeToken: WETH, ...o });
    const flows = [
      flow({ logIndex: 1, blockNumber: BigInt("100"), kind: "deposit", amountRaw: big }),
      flow({ logIndex: 2, blockNumber: BigInt("100"), kind: "deposit", amountRaw: BigInt("1") }),
      flow({ logIndex: 3, blockNumber: BigInt("200"), kind: "claim", amountRaw: big, sender: null }),
      flow({ logIndex: 4, blockNumber: BigInt("300"), kind: "deposit", amountRaw: pow(10, 30) }),
    ];
    await store().insertFlows(flows);
    await store().insertFlows(flows); // idempotent
    expect(await count("fee_locker_flows")).toBe(4);

    const at200 = await store().sumFlows(CHAIN, BigInt("200"));
    expect(at200).toEqual([{ feeOwner: OWNER1, feeToken: WETH, deposited: big + BigInt("1"), claimed: big }]);
    const at99 = await store().sumFlows(CHAIN, BigInt("99"));
    expect(at99).toEqual([]);
    const at300 = await store().sumFlows(CHAIN, BigInt("300"));
    expect(at300[0].deposited).toBe(big + BigInt("1") + pow(10, 30));
    expect(await store().sumFlows(1, BigInt("300"))).toEqual([]);
  });

  it("recipient updates round-trip in (block, log) order; known owner set unions old+new MINI recipients", async () => {
    const u = (o: Partial<RecipientUpdate> & Pick<RecipientUpdate, "logIndex" | "blockNumber" | "oldRecipient" | "newRecipient">): RecipientUpdate => ({
      chainId: CHAIN, txHash: "0x" + "e".repeat(64), locker: LOCKER, tokenAddress: MINI_TOKEN, rewardIndex: 0, ...o });
    const updates = [
      u({ logIndex: 9, blockNumber: BigInt("50"), oldRecipient: OWNER2, newRecipient: OWNER3 }),
      u({ logIndex: 1, blockNumber: BigInt("50"), oldRecipient: OWNER1, newRecipient: OWNER2 }),
      u({ logIndex: 2, blockNumber: BigInt("10"), oldRecipient: OWNER1, newRecipient: OWNER1, txHash: "0x" + "d".repeat(64) }),
      u({ logIndex: 3, blockNumber: BigInt("60"), oldRecipient: a("6"), newRecipient: a("6"), tokenAddress: T1 }),
    ];
    await store().insertRecipientUpdates(updates);
    await store().insertRecipientUpdates(updates);
    expect(await count("fee_recipient_updates")).toBe(4);

    const got = await store().getRecipientUpdates(CHAIN, MINI_TOKEN.toUpperCase().replace("0X", "0x"));
    expect(got.map((x) => [x.blockNumber, x.logIndex])).toEqual([[BigInt("10"), 2], [BigInt("50"), 1], [BigInt("50"), 9]]);
    expect(got[1]).toMatchObject({ chainId: CHAIN, locker: LOCKER, tokenAddress: MINI_TOKEN, rewardIndex: 0, oldRecipient: OWNER1, newRecipient: OWNER2 });

    const owners = (await store().getKnownOwnerSet(CHAIN)).sort();
    expect(owners).toEqual([OWNER1, OWNER2, OWNER3]);
    expect(await store().getKnownOwnerSet(1)).toEqual([]);
  });

  it("cursor: null, then set, then overwritten", async () => {
    expect(await store().getCursor(CHAIN, "clanker")).toBeNull();
    await store().setCursor(CHAIN, "clanker", pow(2, 40));
    expect(await store().getCursor(CHAIN, "clanker")).toBe(pow(2, 40));
    await store().setCursor(CHAIN, "clanker", pow(2, 40) + BigInt("1"));
    expect(await store().getCursor(CHAIN, "clanker")).toBe(pow(2, 40) + BigInt("1"));
    expect(await store().getCursor(CHAIN, "other")).toBeNull();
  });

  it("token decimals meta: null, set, first write wins", async () => {
    expect(await store().getDecimals(CHAIN, USDC)).toBeNull();
    await store().setDecimals(CHAIN, USDC.toUpperCase().replace("0X", "0x"), 6);
    await store().setDecimals(CHAIN, USDC, 18);
    expect(await store().getDecimals(CHAIN, USDC)).toBe(6);
  });

  it("listUnpricedKeys buckets by UTC day and returns every unpriced (chain, token, day)", async () => {
    const keys = await store().listUnpricedKeys(100);
    const norm = keys.map((k) => `${k.chainId}|${k.token}|${k.day}`).sort();
    expect(norm).toEqual([
      `${CHAIN}|${UNPRICED}|2026-09-01`,
      `${CHAIN}|${USDC}|2026-09-01`,
      `${CHAIN}|${USDC}|2026-09-02`,
      `${CHAIN}|${WETH}|2026-09-01`,
      `${CHAIN}|${WETH}|2026-09-02`,
    ].sort());
    // ORDER BY day DESC then LIMIT
    const limited = await store().listUnpricedKeys(2);
    expect(limited).toHaveLength(2);
    expect(limited.every((k) => k.day === "2026-09-02")).toBe(true);
  });

  it("listUnpricedKeys limits to the given chains", async () => {
    expect(await store().listUnpricedKeys(100, [CHAIN + 1])).toEqual([]);
    expect(await store().listUnpricedKeys(100, [])).toEqual([]);
    expect((await store().listUnpricedKeys(100, [CHAIN])).length).toBe((await store().listUnpricedKeys(100)).length);
  });

  it("price cache: null excluded for 24h, stale null retried, first real price is never overwritten", async () => {
    const s = store();
    expect(await s.getPrice(CHAIN, UNPRICED, "2026-09-01")).toBeUndefined();

    await s.upsertPrice(CHAIN, UNPRICED, "2026-09-01", null, "test");
    const fresh = await s.getPrice(CHAIN, UNPRICED, "2026-09-01");
    expect(fresh?.price).toBeNull();
    expect(fresh?.fetchedAt).toBeInstanceOf(Date);
    let keys = await s.listUnpricedKeys(100);
    expect(keys.find((k) => k.token === UNPRICED)).toBeUndefined();

    // age the null attempt past 24h: it becomes retryable again
    await testDb().execute(sql`UPDATE fee_token_prices SET fetched_at = now() - interval '25 hours' WHERE token = ${UNPRICED}`);
    keys = await s.listUnpricedKeys(100);
    expect(keys.find((k) => k.token === UNPRICED)).toBeDefined();
    // a retry may overwrite the stale null row (source changes)
    await s.upsertPrice(CHAIN, UNPRICED, "2026-09-01", null, "retry");
    expect((await q(sql`SELECT source FROM fee_token_prices WHERE token = ${UNPRICED}`))[0].source).toBe("retry");
    // restore a fresh null so UNPRICED stays NULL-priced for later tests
    await testDb().execute(sql`UPDATE fee_token_prices SET fetched_at = now() WHERE token = ${UNPRICED}`);

    await s.upsertPrice(CHAIN, WETH, "2026-09-01", 2000, "llama");
    await s.upsertPrice(CHAIN, WETH, "2026-09-01", 9999, "other"); // must NOT overwrite
    expect((await s.getPrice(CHAIN, WETH, "2026-09-01"))?.price).toBe(2000);
    expect((await q(sql`SELECT source FROM fee_token_prices WHERE token = ${WETH}`))[0].source).toBe("llama");

    await s.upsertPrice(CHAIN, WETH, "2026-09-02", 3000, "llama");
    await s.upsertPrice(CHAIN, USDC.toUpperCase().replace("0X", "0x"), "2026-09-01", 1, "llama");
    await s.upsertPrice(CHAIN, USDC, "2026-09-02", 1, "llama");
  });

  it("applyPrices fills price_usd and usd_at_earn once, returns the count, leaves unpriceable rows NULL", async () => {
    const s = store();
    expect(await s.applyPrices()).toBe(8); // all but the UNPRICED-token row
    expect(await s.applyPrices()).toBe(0); // idempotent: only NULL rows are touched

    const usd = async (log: number, leg = 0) => {
      const r = await q(sql`SELECT price_usd, usd_at_earn, priced_at FROM fee_events WHERE log_index = ${log} AND leg = ${leg}`);
      return { price: r[0].price_usd == null ? null : Number(r[0].price_usd), usd: r[0].usd_at_earn == null ? null : Number(r[0].usd_at_earn), pricedAt: r[0].priced_at };
    };
    expect(await usd(1)).toMatchObject({ price: 2000, usd: 2000 });   // 1 WETH @ 2000 (day 09-01, 23:59:59Z)
    expect(await usd(2)).toMatchObject({ price: 3000, usd: 6000 });   // 2 WETH @ 3000 (day 09-02, 00:00:01Z)
    expect(await usd(3)).toMatchObject({ usd: 1000 });                // 0.5 WETH
    expect(await usd(3, 1)).toMatchObject({ usd: 500 });              // 0.25 WETH
    expect(await usd(6)).toMatchObject({ price: 1, usd: 3 });         // 3 USDC (6 decimals)
    expect(await usd(8)).toMatchObject({ usd: 4 });
    expect((await usd(1)).pricedAt).not.toBeNull();
    expect(await usd(7)).toEqual({ price: null, usd: null, pricedAt: null });

    // a price is frozen once applied: a later day-price change cannot rewrite history
    await testDb().execute(sql`UPDATE fee_token_prices SET price_usd = 1 WHERE token = ${WETH}`);
    expect(await s.applyPrices()).toBe(0);
    expect((await usd(1)).usd).toBe(2000);
    await testDb().execute(sql`UPDATE fee_token_prices SET price_usd = 2000 WHERE token = ${WETH} AND day = '2026-09-01'`);
    await testDb().execute(sql`UPDATE fee_token_prices SET price_usd = 3000 WHERE token = ${WETH} AND day = '2026-09-02'`);
  });

  it("views aggregate the right roles, days and unpriced counts", async () => {
    // v_platform_revenue_daily: platform only, MINI token excluded, per UTC day
    const plat = await q(sql`SELECT day::text AS day, chain_id, protocol, usd, unpriced FROM v_platform_revenue_daily ORDER BY day, protocol`);
    expect(plat.map((r) => [r.day, r.protocol, Number(r.usd), Number(r.unpriced)])).toEqual([
      ["2026-09-01", "clanker", 2000, 1],  // log 1 (2000 usd) + unpriced log 7; MINI log 5 excluded
      ["2026-09-02", "clanker", 6000, 0],
      ["2026-09-02", "doppler", 4, 0],
    ]);

    // v_gross_fees_daily: clanker platform+creator+mini_buyback+referrer; doppler platform excluded; mini_owner excluded
    const gross = await q(sql`SELECT day::text AS day, protocol, usd, unpriced FROM v_gross_fees_daily ORDER BY day, protocol`);
    // 09-01 clanker: platform 2000 + MINI-token platform 9 WETH (18000, gross includes it) + creator 1000 + buyback 500 + referrer 200; unpriced log 7
    expect(gross.map((r) => [r.day, r.protocol, Number(r.usd), Number(r.unpriced)])).toEqual([
      ["2026-09-01", "clanker", 2000 + 18000 + 1000 + 500 + 200, 1],
      ["2026-09-02", "clanker", 6000, 0],
    ]);

    const mini = await q(sql`SELECT day::text AS day, fee_token, amount_raw, decimals, usd, unpriced, deposits FROM v_mini_fees_daily`);
    expect(mini).toHaveLength(1);
    expect(mini[0]).toMatchObject({ day: "2026-09-01", fee_token: USDC });
    expect(Number(mini[0].amount_raw)).toBe(3_000_000);
    expect([Number(mini[0].decimals), Number(mini[0].usd), Number(mini[0].unpriced), Number(mini[0].deposits)]).toEqual([6, 3, 0, 1]);

    const creator = await q(sql`SELECT day::text AS day, usd, unpriced FROM v_creator_earnings_daily`);
    expect(creator.map((r) => [r.day, Number(r.usd), Number(r.unpriced)])).toEqual([["2026-09-01", 1000, 0]]);

    const ref = await q(sql`SELECT token_address, recipient, usd, unpriced FROM v_referrer_earnings_by_token`);
    expect(ref).toHaveLength(1);
    expect(ref[0]).toMatchObject({ token_address: T1, recipient: REF.toLowerCase() });
    expect(Number(ref[0].usd)).toBe(200);

    const totals = await q(sql`SELECT token_address, fees_generated_usd, platform_usd, unpriced FROM v_fee_totals_by_token ORDER BY token_address`);
    const byTok = Object.fromEntries(totals.map((r) => [r.token_address as string, r]));
    expect(Number(byTok[T1].fees_generated_usd)).toBe(2000 + 6000 + 1000 + 500 + 200);
    expect(Number(byTok[T1].platform_usd)).toBe(8000);
    expect(Number(byTok[T2].fees_generated_usd)).toBe(4);
    expect(Number(byTok[T2].unpriced)).toBe(1);
    expect(byTok[MINI_TOKEN]).toBeDefined();
    expect(totals.find((r) => r.token_address == null)).toBeUndefined(); // null-token (mini_owner) rows excluded
  });

  // v2.5 (migration 0023): EarnKit's builder_bonus slot is part of a coin's GROSS fees (every slot
  // sums to the post-protocol-cut pool) but is neither platform revenue nor the MINI buyback.
  it("builder_bonus counts toward gross fees but is excluded from platform/creator/referrer views", async () => {
    const s = store();
    await s.upsertPrice(CHAIN, WETH, "2026-09-03", 4000, "llama");
    await s.insertFeeEvents([
      ev({ logIndex: 20, role: "builder_bonus", blockTime: ts("2026-09-03T12:00:00Z"), amountRaw: BigInt("500000000000000000"), tokenAddress: T1 }), // 0.5 WETH @ 4000 = 2000
    ]);
    expect(await s.applyPrices()).toBe(1);

    const gross = await q(sql`SELECT usd FROM v_gross_fees_daily WHERE day = '2026-09-03' AND protocol = 'clanker'`);
    expect(gross).toHaveLength(1);
    expect(Number(gross[0].usd)).toBe(2000);

    // Not platform revenue, not creator earnings, not a referrer payout — all exclude it by role filter.
    expect(await q(sql`SELECT 1 FROM v_platform_revenue_daily WHERE day = '2026-09-03'`)).toHaveLength(0);
    expect(await q(sql`SELECT 1 FROM v_creator_earnings_daily WHERE day = '2026-09-03'`)).toHaveLength(0);
    expect(await q(sql`SELECT 1 FROM fee_events WHERE log_index = 20 AND role = 'referrer'`)).toHaveLength(0);
  });

  it("refreshTokenFeeCache writes fees_generated_usd case-insensitively, then is a no-op", async () => {
    await testDb().execute(sql`INSERT INTO deployed_tokens (token_address, chain_id, protocol, locker, symbol) VALUES
      (${T1.toUpperCase().replace("0X", "0x")}, ${CHAIN}, 'clanker', ${"0x" + "AB".repeat(20)}, 'T1'),
      (${T2}, ${CHAIN}, 'doppler', NULL, 'T2'),
      (${a("f")}, ${CHAIN}, 'clanker', '', 'NOEV'),
      (${a("8")}, 1, 'clanker', ${LOCKER}, 'OTHERCHAIN')`);
    const s = store();
    expect(await s.refreshTokenFeeCache()).toBe(2);
    const rows2 = await q(sql`SELECT symbol, fees_generated_usd FROM deployed_tokens ORDER BY symbol`);
    const m = Object.fromEntries(rows2.map((r) => [r.symbol as string, r.fees_generated_usd]));
    // 9700 (platform+creator+mini_buyback+referrer, see above) + 2000 from the builder_bonus event
    // the previous test added for T1 — fees_generated_usd has no role filter, by design.
    expect(Number(m.T1)).toBe(9700 + 2000);
    expect(Number(m.T2)).toBe(4);
    expect(m.NOEV).toBeNull();
    expect(await s.refreshTokenFeeCache()).toBe(0);
  });

  it("read.ts: platform revenue all-time and since, referrer earnings", async () => {
    // all-time platform (MINI excluded): 2000 + 6000 + 4, unpriced 1
    expect(await getPlatformRevenue()).toEqual({ usd: 8004, unpriced: 1 });
    // since 2026-09-02 (inclusive of that UTC day)
    expect(await getPlatformRevenue(new Date("2026-09-02T12:00:00Z"))).toEqual({ usd: 6004, unpriced: 0 });
    // empty window -> zeros, not NaN
    expect(await getPlatformRevenue(new Date("2030-01-01T00:00:00Z"))).toEqual({ usd: 0, unpriced: 0 });

    const earn = await getReferrerEarnings(REF); // mixed-case input is lowercased
    expect([...earn.entries()]).toEqual([[T1, { usd: 200, unpriced: 0 }]]);
    expect((await getReferrerEarnings(a("0"))).size).toBe(0);
  });

  it("isKnownToken and listClankerLockers", async () => {
    const s = store();
    expect(await s.isKnownToken(CHAIN, T1)).toBe(true);
    expect(await s.isKnownToken(CHAIN, T1.toUpperCase().replace("0X", "0x"))).toBe(true);
    expect(await s.isKnownToken(CHAIN, a("0"))).toBe(false);
    expect(await s.isKnownToken(1, T1)).toBe(false);
    // only protocol='clanker' with a non-null, non-empty locker, lowercased, distinct
    expect(await s.listClankerLockers()).toEqual([
      { chainId: 1, locker: LOCKER },
      { chainId: CHAIN, locker: "0x" + "ab".repeat(20) },
    ]);
  });

  it("recordReconciliation inserts a row", async () => {
    await store().recordReconciliation({ chainId: CHAIN, headBlock: BigInt("12345"), feeOwner: OWNER1.toUpperCase().replace("0X", "0x"), feeToken: WETH, expected: pow(2, 70), onchain: pow(2, 70) - BigInt("1"), ok: false });
    const r = await q(sql`SELECT chain_id, head_block, fee_owner, expected_raw, onchain_raw, ok FROM fee_reconciliation_runs`);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ fee_owner: OWNER1, ok: false });
    expect(String(r[0].expected_raw)).toBe((pow(2, 70)).toString());
    expect(String(r[0].onchain_raw)).toBe((pow(2, 70) - BigInt("1")).toString());
  });
});
