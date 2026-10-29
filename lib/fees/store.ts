import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "./types";
import { MINI_TOKEN } from "./config";

export interface FlowTotal { feeOwner: string; feeToken: string; deposited: bigint; claimed: bigint }
export interface FeeStore {
  getCursor(chainId: number, stream: string): Promise<bigint | null>;
  setCursor(chainId: number, stream: string, block: bigint): Promise<void>;
  insertRecipientUpdates(rows: RecipientUpdate[]): Promise<void>;
  getRecipientUpdates(chainId: number, token: string): Promise<RecipientUpdate[]>;
  /** Returns distinct old and new MINI token recipients (reward owners history) */
  getKnownOwnerSet(chainId: number): Promise<string[]>;
  insertFlows(rows: FlowRow[]): Promise<void>;
  sumFlows(chainId: number, upToBlock: bigint): Promise<FlowTotal[]>;
  insertFeeEvents(rows: FeeEventRow[]): Promise<void>;
  getDecimals(chainId: number, token: string): Promise<number | null>;
  setDecimals(chainId: number, token: string, decimals: number): Promise<void>;
  recordReconciliation(r: { chainId: number; headBlock: bigint; feeOwner: string; feeToken: string; expected: bigint; onchain: bigint; ok: boolean }): Promise<void>;
  /** Returns fee events missing prices, excluding permanently-stale entries (fetched >24h ago with null price) */
  /** Unpriced (chain, token, day) keys, newest day first; `chainIds` limits them to those chains. */
  listUnpricedKeys(limit: number, chainIds?: number[]): Promise<Array<{ chainId: number; token: string; day: string }>>;
  getPrice(chainId: number, token: string, day: string): Promise<{ price: number | null; fetchedAt: Date } | undefined>;
  upsertPrice(chainId: number, token: string, day: string, price: number | null, source: string): Promise<void>;
  applyPrices(): Promise<number>;
  refreshTokenFeeCache(): Promise<number>;
  /** Distinct (chain, LP locker) pairs our Clanker launches recorded in deployed_tokens.locker (lowercased). */
  listClankerLockers(): Promise<Array<{ chainId: number; locker: string }>>;
  /** Whether tokens.fun deployed this token (it has a deployed_tokens row on that chain). */
  isKnownToken(chainId: number, token: string): Promise<boolean>;
  /** deployed_tokens.source for this token (e.g. 'earnkit', 'api', 'minidev'), or null if unknown. */
  getTokenSource(chainId: number, token: string): Promise<string | null>;
}

const lc = (s: string) => s.toLowerCase();
type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => ((r as { rows?: Row[] }).rows ?? (r as Row[]));

export function toFeeEventValues(r: FeeEventRow): unknown[] {
  return [r.chainId, lc(r.txHash), r.logIndex, r.leg, r.blockNumber.toString(), r.blockTime.toISOString(),
    r.tokenAddress ? lc(r.tokenAddress) : null, r.protocol, r.source, r.role, r.slotIndex,
    lc(r.recipient), lc(r.feeToken), r.amountRaw.toString(), r.decimals];
}

async function insertChunked<T>(items: T[], build: (chunk: T[]) => SQL) {
  for (let i = 0; i < items.length; i += 200) await db.execute(build(items.slice(i, i + 200)));
}

export function createDbFeeStore(): FeeStore {
  return {
    async getCursor(chainId, stream) {
      const r = rows(await db.execute(sql`SELECT last_block FROM fee_index_cursor WHERE chain_id = ${chainId} AND stream = ${stream}`));
      return r[0] ? BigInt(String(r[0].last_block)) : null;
    },
    async setCursor(chainId, stream, block) {
      await db.execute(sql`INSERT INTO fee_index_cursor (chain_id, stream, last_block, updated_at)
        VALUES (${chainId}, ${stream}, ${block.toString()}, now())
        ON CONFLICT (chain_id, stream) DO UPDATE SET last_block = EXCLUDED.last_block, updated_at = now()`);
    },
    async insertRecipientUpdates(items) {
      await insertChunked(items, (c) => sql`INSERT INTO fee_recipient_updates
        (chain_id, tx_hash, log_index, block_number, locker, token_address, reward_index, old_recipient, new_recipient)
        VALUES ${sql.join(c.map((u) => sql`(${u.chainId}, ${lc(u.txHash)}, ${u.logIndex}, ${u.blockNumber.toString()}, ${lc(u.locker)}, ${lc(u.tokenAddress)}, ${u.rewardIndex}, ${lc(u.oldRecipient)}, ${lc(u.newRecipient)})`), sql`, `)}
        ON CONFLICT DO NOTHING`);
    },
    async getRecipientUpdates(chainId, token) {
      const r = rows(await db.execute(sql`SELECT * FROM fee_recipient_updates WHERE chain_id = ${chainId} AND token_address = ${lc(token)} ORDER BY block_number, log_index`));
      return r.map((x) => ({
        chainId: Number(x.chain_id), txHash: String(x.tx_hash), logIndex: Number(x.log_index), blockNumber: BigInt(String(x.block_number)),
        locker: String(x.locker), tokenAddress: String(x.token_address), rewardIndex: Number(x.reward_index),
        oldRecipient: String(x.old_recipient), newRecipient: String(x.new_recipient),
      }));
    },
    async getKnownOwnerSet(chainId) {
      const r = rows(await db.execute(sql`SELECT DISTINCT new_recipient AS a FROM fee_recipient_updates WHERE chain_id = ${chainId} AND token_address = ${MINI_TOKEN}
        UNION SELECT DISTINCT old_recipient FROM fee_recipient_updates WHERE chain_id = ${chainId} AND token_address = ${MINI_TOKEN}`));
      return r.map((x) => String(x.a));
    },
    async insertFlows(items) {
      await insertChunked(items, (c) => sql`INSERT INTO fee_locker_flows
        (chain_id, tx_hash, log_index, block_number, kind, sender, fee_owner, fee_token, amount_raw)
        VALUES ${sql.join(c.map((f) => sql`(${f.chainId}, ${lc(f.txHash)}, ${f.logIndex}, ${f.blockNumber.toString()}, ${f.kind}, ${f.sender ? lc(f.sender) : null}, ${lc(f.feeOwner)}, ${lc(f.feeToken)}, ${f.amountRaw.toString()})`), sql`, `)}
        ON CONFLICT DO NOTHING`);
    },
    async sumFlows(chainId, upToBlock) {
      const r = rows(await db.execute(sql`SELECT fee_owner, fee_token,
          COALESCE(SUM(amount_raw) FILTER (WHERE kind = 'deposit'), 0)::text AS dep,
          COALESCE(SUM(amount_raw) FILTER (WHERE kind = 'claim'), 0)::text AS clm
        FROM fee_locker_flows WHERE chain_id = ${chainId} AND block_number <= ${upToBlock.toString()}
        GROUP BY 1, 2`));
      return r.map((x) => ({ feeOwner: String(x.fee_owner), feeToken: String(x.fee_token), deposited: BigInt(String(x.dep)), claimed: BigInt(String(x.clm)) }));
    },
    async insertFeeEvents(items) {
      await insertChunked(items, (c) => sql`INSERT INTO fee_events
        (chain_id, tx_hash, log_index, leg, block_number, block_time, token_address, protocol, source, role, slot_index, recipient, fee_token, amount_raw, decimals)
        VALUES ${sql.join(c.map((e) => sql`(${sql.join(toFeeEventValues(e).map((v) => sql`${v}`), sql`, `)})`), sql`, `)}
        ON CONFLICT DO NOTHING`);
    },
    async getDecimals(chainId, token) {
      const r = rows(await db.execute(sql`SELECT decimals FROM fee_token_meta WHERE chain_id = ${chainId} AND token = ${lc(token)}`));
      return r[0] ? Number(r[0].decimals) : null;
    },
    async setDecimals(chainId, token, decimals) {
      await db.execute(sql`INSERT INTO fee_token_meta (chain_id, token, decimals) VALUES (${chainId}, ${lc(token)}, ${decimals}) ON CONFLICT DO NOTHING`);
    },
    async recordReconciliation(x) {
      await db.execute(sql`INSERT INTO fee_reconciliation_runs (chain_id, head_block, fee_owner, fee_token, expected_raw, onchain_raw, ok)
        VALUES (${x.chainId}, ${x.headBlock.toString()}, ${lc(x.feeOwner)}, ${lc(x.feeToken)}, ${x.expected.toString()}, ${x.onchain.toString()}, ${x.ok})`);
    },
    async listUnpricedKeys(limit, chainIds) {
      if (chainIds && chainIds.length === 0) return [];
      const onChains = chainIds ? sql`AND e.chain_id IN (${sql.join(chainIds.map((c) => sql`${c}`), sql`, `)})` : sql``;
      const r = rows(await db.execute(sql`SELECT DISTINCT e.chain_id, e.fee_token, to_char((e.block_time AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day
        FROM fee_events e
        LEFT JOIN fee_token_prices p ON p.chain_id = e.chain_id AND p.token = e.fee_token AND p.day = (e.block_time AT TIME ZONE 'UTC')::date
       WHERE e.price_usd IS NULL ${onChains}
         AND (p.day IS NULL OR (p.price_usd IS NULL AND p.fetched_at < now() - interval '24 hours'))
       ORDER BY day DESC
       LIMIT ${limit}`));
      return r.map((x) => ({ chainId: Number(x.chain_id), token: String(x.fee_token), day: String(x.day) }));
    },
    async getPrice(chainId, token, day) {
      const r = rows(await db.execute(sql`SELECT price_usd, fetched_at FROM fee_token_prices WHERE chain_id = ${chainId} AND token = ${lc(token)} AND day = ${day}`));
      return r[0] ? { price: r[0].price_usd == null ? null : Number(r[0].price_usd), fetchedAt: new Date(String(r[0].fetched_at)) } : undefined;
    },
    async upsertPrice(chainId, token, day, price, source) {
      await db.execute(sql`INSERT INTO fee_token_prices (chain_id, token, day, price_usd, source, fetched_at)
        VALUES (${chainId}, ${lc(token)}, ${day}, ${price}, ${source}, now())
        ON CONFLICT (chain_id, token, day) DO UPDATE SET price_usd = EXCLUDED.price_usd, source = EXCLUDED.source, fetched_at = now()
        WHERE fee_token_prices.price_usd IS NULL`);
    },
    async applyPrices() {
      const r = rows(await db.execute(sql`WITH upd AS (
          UPDATE fee_events e SET price_usd = p.price_usd,
                 usd_at_earn = (e.amount_raw / power(10::numeric, e.decimals)) * p.price_usd,
                 priced_at = now()
            FROM fee_token_prices p
           WHERE e.price_usd IS NULL AND p.price_usd IS NOT NULL
             AND p.chain_id = e.chain_id AND p.token = e.fee_token
             AND p.day = (e.block_time AT TIME ZONE 'UTC')::date
          RETURNING 1) SELECT COUNT(*)::int AS n FROM upd`));
      return Number(r[0]?.n ?? 0);
    },
    async refreshTokenFeeCache() {
      const r = rows(await db.execute(sql`WITH upd AS (
          UPDATE deployed_tokens d SET fees_generated_usd = t.fees_generated_usd::text
            FROM v_fee_totals_by_token t
           WHERE lower(d.token_address) = t.token_address
             AND d.fees_generated_usd IS DISTINCT FROM t.fees_generated_usd::text
          RETURNING 1) SELECT COUNT(*)::int AS n FROM upd`));
      return Number(r[0]?.n ?? 0);
    },
    async listClankerLockers() {
      const r = rows(await db.execute(sql`SELECT DISTINCT chain_id, lower(locker) AS locker FROM deployed_tokens
        WHERE protocol = 'clanker' AND locker IS NOT NULL AND locker <> '' ORDER BY 1, 2`));
      return r.map((x) => ({ chainId: Number(x.chain_id), locker: String(x.locker) }));
    },
    async isKnownToken(chainId, token) {
      const r = rows(await db.execute(sql`SELECT 1 FROM deployed_tokens WHERE chain_id = ${chainId} AND lower(token_address) = ${lc(token)} LIMIT 1`));
      return r.length > 0;
    },
    async getTokenSource(chainId, token) {
      const r = rows(await db.execute(sql`SELECT source FROM deployed_tokens WHERE chain_id = ${chainId} AND lower(token_address) = ${lc(token)} LIMIT 1`));
      return r[0]?.source == null ? null : String(r[0].source);
    },
  };
}
