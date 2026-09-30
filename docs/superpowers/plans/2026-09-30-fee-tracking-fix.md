# Fee & Revenue Tracking Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace intern-built fee/revenue tracking in tokens.fun and tokens.fun-dashboard with one append-only, onchain-reconciled fee-event ledger. Platform revenue becomes the Clanker Platform-slot share (plus legacy Doppler Rehype fees), priced at earn time.

**Architecture:** A new indexer (`lib/fees/*` in tokens.fun) runs as a Railway cron.
- It scans each chain's Clanker FeeLocker for deposits and claims to tracked owners.
- It fetches those txs' receipts and attributes every deposit to (token, reward slot) with the onchain-verified algorithm.
- It writes `fee_events` rows keyed by `(chain_id, tx_hash, log_index, leg)`, prices them once per day via DefiLlama, and reconciles against `FeeLocker.availableFees`.
- Both apps read SQL views over `fee_events`. Old writers and readers are removed only after a shadow comparison passes.

**Tech Stack:** Next.js 15 / TypeScript, drizzle-orm (neon-http), `@neondatabase/serverless`, viem, vitest, tsx scripts, Railway cron services.

**Spec:** `docs/superpowers/specs/2026-09-30-fee-tracking-fix-design.md` (this worktree, branch `fix/fee-tracking`). EA context: `~/Desktop/Code/jenil.ai/docs/superpowers/specs/2026-09-30-jenil-ea-design.md` §6.

**Worktrees:**
- tokens.fun: `/Users/jenil/Desktop/Code/Tokens/tokens.fun-fee-fix` (branch `fix/fee-tracking` off `origin/main`). Never touch the main checkout at `…/tokens.fun`; it holds unrelated WIP.
- dashboard: create `git -C /Users/jenil/Desktop/Code/Tokens/tokens.fun-dashboard worktree add -b fix/fee-tracking ../tokens.fun-dashboard-fee-fix origin/main` before Task 14.

## Global Constraints

**Revenue definitions**
- **Revenue:** Clanker **Platform slot (index 0)** fees for every Clanker token whose slot-0 recipient is the platform wallet (`ADMIN_WALLET_ADDRESS` = `0xc8A889577446153e28D42254B75238Ae31EC7D57`), MINI excluded, plus legacy Doppler **Rehype/hook fee WETH transferred to the treasury**.
- **Never revenue:** the MINI-buyback slot (`0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1`), the Doppler buyback, creator and referrer slots, protocol cuts, MINI's own pool fees, and plain treasury transfers.
- **Role by slot index:** 0 `platform`, 1 `creator`, 2 `mini_buyback`, 3 `referrer`. For MINI (`0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07`) every slot is `mini_owner`. Role is **never** derived from a recipient address.

**Data rules**
- **Dedupe:** the primary key `(chain_id, tx_hash, log_index, leg)` with `ON CONFLICT DO NOTHING`. Rows are never updated except to set a NULL price once.
- **Pricing:**
  - Use the DefiLlama historical price for the fee token on the event's UTC day (`searchWidth=12h`).
  - If there's no price, `price_usd` stays NULL and the event is excluded from USD sums. Unpriced counts are exposed. **Never count as $0.**
- **Scanning:**
  - `getLogs` chunks of ≤10,000 blocks (configurable per chain). Scan only to `head − confirmations`, re-scanning `50` blocks of overlap.
  - A large-range `getLogs` was observed returning partial results silently. Reconciliation is the guard.
- **Reconciliation:** for every tracked (owner, fee token), Σdeposits − Σclaims (both claim events) must equal `availableFees(owner, token)` at the scanned head. A mismatch records a failed run and makes the cron exit non-zero.
- **Unknown lockers:** any deposit to the platform wallet whose `sender` is not a configured locker makes the run fail loudly ("unknown locker").

**Code and process**
- Use `BigInt(n)` rather than `n` literals, to match the existing code.
- Wrap viem clients with `chainTransport(chainId)` from `lib/launch/chainRpc.ts`.
- Migrations are hand-written SQL in `db/migrations/NNNN_*.sql`, applied by a `scripts/run-migration-NNNN.mjs` runner (pattern: `scripts/run-migration-017.mjs`). Also mirror the tables in `db/schema.ts`.
- Tests: vitest, `npm test`. Typecheck: `npx tsc --noEmit`. Lint: `npm run lint`.
- **Production writes happen only in the Task 12 gate, with Jenil's explicit go-ahead.** Before that, the migration runner and indexer are exercised only by unit tests.

## Review Focus

1. **A multi-token tx** (one receipt, several ClaimedRewards from the same locker, e.g. Robinhood `0x0ce1f327ed447352388d11b31fbb390cc9ad7e9335374171c2b24775b955de81`) must attribute each deposit to its own token. Covered by a fixture test in Task 3.
2. **A MINI recipient change mid-history** (`0x7495…` → `0x99be…` → `0x7c04…`, blocks 38,675,864 / 38,688,625) must attribute each period's deposits to MINI with role `mini_owner`. Covered by the `recipientsAt` tests in Task 4 and the MINI golden check in Task 11.
3. **A token our wallet is paid by, which is not in `deployed_tokens`** (e.g. deleted test tokens with slot 0 = platform) must still count as platform revenue. A third-party token that pays `0x7c04` in a non-MINI context must not. Covered by the eligibility tests in Task 7.
4. **A re-run over an already-indexed range** (overlap, a crashed run, a manual backfill) must not change any total. Covered by the idempotency test in Task 7.
5. **An unpriced fee token** (small Clanker tokens, MINI on some days) must show up as "n unpriced", not $0 and not a failure. Covered by the pricing-pass tests in Task 10 and the view query tests in Task 13.

---

## File Structure

**tokens.fun (worktree `tokens.fun-fee-fix`)**

| File | Responsibility |
|---|---|
| `db/migrations/0022_fee_events.sql` | New tables and views (additive only) |
| `scripts/run-migration-0022.mjs` | Applies 0022 |
| `db/schema.ts` | Drizzle mirrors of the new tables; `feesGeneratedUsd` column |
| `lib/fees/config.ts` | Chains, lockers, fee lockers, start blocks, MINI constants, platform wallet |
| `lib/fees/abi.ts` | Event and read ABIs (verified onchain 2026-09-30) |
| `lib/fees/types.ts` | `FeeEventRow`, `Role`, `FlowRow`, `RecipientUpdate` |
| `lib/fees/attribution.ts` | Pure receipt → (token, slot) attribution + verification |
| `lib/fees/recipients.ts` | Pure `recipientsAt`, `roleFor`, `isTrackedToken`, `chunkRanges` |
| `lib/fees/pricing.ts` | DefiLlama client (injected fetch), `usdAtEarn` |
| `lib/fees/store.ts` | All DB reads/writes for the indexer |
| `lib/fees/clankerIndexer.ts` | Per-chain Clanker scan orchestration |
| `lib/fees/dopplerIndexer.ts` | Legacy Doppler: Rehype fee WETH to treasury + gross Collect |
| `lib/fees/reconcile.ts` | Pure comparison + onchain check runner |
| `lib/fees/pricePass.ts` | Prices NULL rows; refreshes `deployed_tokens.fees_generated_usd` |
| `lib/fees/run.ts` | Runs all of the above; returns a structured report |
| `lib/fees/read.ts` | App read helpers over the views |
| `scripts/index-fees.ts` | Cron/backfill entry |
| `scripts/fees/record-fixture.ts` | Records receipts for tests |
| `scripts/compare-fee-index.ts` | Shadow comparison against audit golden values |
| `railway.fee-index-cron.toml` | Cron service config |
| `lib/fees/__tests__/*` | Unit tests + `fixtures/*.json` |

**tokens.fun-dashboard (worktree `tokens.fun-dashboard-fee-fix`)**

| File | Responsibility |
|---|---|
| `lib/queries/fee-events.ts` | Reads over the views (neon tagged template) |
| `lib/queries/mini-fees.ts` | Rewritten to read `fee_events` |
| `lib/queries/market.ts` | Revenue and fees from the views |
| `app/page.tsx` | Relabelled cards |
| `db/schema.ts` | `feesGeneratedUsd` |

---

### Task 1: Schema, migration and runner

**Files:**
- Create: `db/migrations/0022_fee_events.sql`, `scripts/run-migration-0022.mjs`
- Modify: `db/schema.ts` (append tables; add column to `deployedTokens`)

**Interfaces:**
- Produces: tables `fee_events`, `fee_locker_flows`, `fee_recipient_updates`, `fee_index_cursor`, `fee_token_prices`, `fee_token_meta`, `fee_reconciliation_runs`; column `deployed_tokens.fees_generated_usd text`; views `v_platform_revenue_daily`, `v_mini_fees_daily`, `v_gross_fees_daily`, `v_creator_earnings_daily`, `v_referrer_earnings_by_token`, `v_fee_totals_by_token`.

- [ ] **Step 1: Write the migration**

`db/migrations/0022_fee_events.sql`:
```sql
-- Append-only fee ledger (see docs/superpowers/specs/2026-09-30-fee-tracking-fix-design.md).
-- Additive only: no existing table or column is changed. Safe to run before the code deploy.
CREATE TABLE IF NOT EXISTS fee_events (
  chain_id integer NOT NULL,
  tx_hash varchar(66) NOT NULL,
  log_index integer NOT NULL,
  leg smallint NOT NULL DEFAULT 0,
  block_number bigint NOT NULL,
  block_time timestamptz NOT NULL,
  token_address varchar(42),
  protocol varchar(10) NOT NULL,
  source varchar(24) NOT NULL,
  role varchar(16) NOT NULL,
  slot_index smallint,
  recipient varchar(42) NOT NULL,
  fee_token varchar(42) NOT NULL,
  amount_raw numeric NOT NULL,
  decimals smallint NOT NULL,
  price_usd numeric,
  usd_at_earn numeric,
  priced_at timestamptz,
  inserted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, tx_hash, log_index, leg)
);
CREATE INDEX IF NOT EXISTS fee_events_role_time_idx ON fee_events (role, block_time);
CREATE INDEX IF NOT EXISTS fee_events_token_idx ON fee_events (token_address);
CREATE INDEX IF NOT EXISTS fee_events_unpriced_idx ON fee_events (chain_id, fee_token) WHERE price_usd IS NULL;

CREATE TABLE IF NOT EXISTS fee_locker_flows (
  chain_id integer NOT NULL,
  tx_hash varchar(66) NOT NULL,
  log_index integer NOT NULL,
  block_number bigint NOT NULL,
  kind varchar(8) NOT NULL,
  sender varchar(42),
  fee_owner varchar(42) NOT NULL,
  fee_token varchar(42) NOT NULL,
  amount_raw numeric NOT NULL,
  PRIMARY KEY (chain_id, tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS fee_locker_flows_owner_idx ON fee_locker_flows (chain_id, fee_owner, fee_token);

CREATE TABLE IF NOT EXISTS fee_recipient_updates (
  chain_id integer NOT NULL,
  tx_hash varchar(66) NOT NULL,
  log_index integer NOT NULL,
  block_number bigint NOT NULL,
  locker varchar(42) NOT NULL,
  token_address varchar(42) NOT NULL,
  reward_index smallint NOT NULL,
  old_recipient varchar(42) NOT NULL,
  new_recipient varchar(42) NOT NULL,
  PRIMARY KEY (chain_id, tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS fee_recipient_updates_token_idx ON fee_recipient_updates (chain_id, token_address);

CREATE TABLE IF NOT EXISTS fee_index_cursor (
  chain_id integer NOT NULL,
  stream varchar(32) NOT NULL,
  last_block bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, stream)
);

CREATE TABLE IF NOT EXISTS fee_token_prices (
  chain_id integer NOT NULL,
  token varchar(42) NOT NULL,
  day date NOT NULL,
  price_usd numeric,
  source varchar(16) NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, token, day)
);

CREATE TABLE IF NOT EXISTS fee_token_meta (
  chain_id integer NOT NULL,
  token varchar(42) NOT NULL,
  decimals smallint NOT NULL,
  PRIMARY KEY (chain_id, token)
);

CREATE TABLE IF NOT EXISTS fee_reconciliation_runs (
  id bigserial PRIMARY KEY,
  run_at timestamptz NOT NULL DEFAULT now(),
  chain_id integer NOT NULL,
  head_block bigint NOT NULL,
  fee_owner varchar(42) NOT NULL,
  fee_token varchar(42) NOT NULL,
  expected_raw numeric NOT NULL,
  onchain_raw numeric NOT NULL,
  ok boolean NOT NULL
);

ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS fees_generated_usd text;

CREATE OR REPLACE VIEW v_platform_revenue_daily AS
  SELECT (block_time AT TIME ZONE 'UTC')::date AS day, chain_id, protocol,
         COALESCE(SUM(usd_at_earn), 0) AS usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced
    FROM fee_events
   WHERE role = 'platform'
     AND COALESCE(lower(token_address), '') <> '0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07'
   GROUP BY 1, 2, 3;

CREATE OR REPLACE VIEW v_mini_fees_daily AS
  SELECT (block_time AT TIME ZONE 'UTC')::date AS day, fee_token,
         SUM(amount_raw) AS amount_raw, MAX(decimals) AS decimals,
         COALESCE(SUM(usd_at_earn), 0) AS usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced,
         COUNT(*) AS deposits
    FROM fee_events
   WHERE role = 'mini_owner'
   GROUP BY 1, 2;

-- Gross LP fees generated by launched tokens (Clanker: all slots = post-protocol pool; Doppler: Collect).
CREATE OR REPLACE VIEW v_gross_fees_daily AS
  SELECT (block_time AT TIME ZONE 'UTC')::date AS day, chain_id, protocol,
         COALESCE(SUM(usd_at_earn), 0) AS usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced
    FROM fee_events
   WHERE role IN ('platform', 'creator', 'mini_buyback', 'referrer', 'gross')
     AND NOT (protocol = 'doppler' AND role = 'platform')
   GROUP BY 1, 2, 3;

CREATE OR REPLACE VIEW v_creator_earnings_daily AS
  SELECT (block_time AT TIME ZONE 'UTC')::date AS day, chain_id,
         COALESCE(SUM(usd_at_earn), 0) AS usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced
    FROM fee_events
   WHERE role = 'creator'
   GROUP BY 1, 2;

CREATE OR REPLACE VIEW v_referrer_earnings_by_token AS
  SELECT lower(token_address) AS token_address, lower(recipient) AS recipient,
         COALESCE(SUM(usd_at_earn), 0) AS usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced
    FROM fee_events
   WHERE role = 'referrer'
   GROUP BY 1, 2;

CREATE OR REPLACE VIEW v_fee_totals_by_token AS
  SELECT lower(token_address) AS token_address,
         COALESCE(SUM(usd_at_earn), 0) AS fees_generated_usd,
         COALESCE(SUM(usd_at_earn) FILTER (WHERE role = 'platform'), 0) AS platform_usd,
         COUNT(*) FILTER (WHERE usd_at_earn IS NULL) AS unpriced
    FROM fee_events
   WHERE token_address IS NOT NULL
   GROUP BY 1;
```

- [ ] **Step 2: Write the runner**

`scripts/run-migration-0022.mjs`: copy `scripts/run-migration-017.mjs` verbatim, with three changes:
- `sqlPath` → `"0022_fee_events.sql"`.
- Replace the statement splitter. Views contain no `;` inside, so the existing `/;\s*\n/` split works; keep it.
- Replace the verify query with:
```js
const verify = await client.query(
  `SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('fee_events','fee_locker_flows','fee_recipient_updates','fee_index_cursor',
                         'fee_token_prices','fee_token_meta','fee_reconciliation_runs',
                         'v_platform_revenue_daily','v_mini_fees_daily','v_gross_fees_daily',
                         'v_creator_earnings_daily','v_referrer_earnings_by_token','v_fee_totals_by_token')
    ORDER BY table_name`,
);
console.log(`Verified ${verify.length}/13 relations:`, verify.map((r) => r.table_name));
if (verify.length !== 13) process.exit(1);
```

- [ ] **Step 3: Mirror in drizzle**

Append to `db/schema.ts` (the import line already has `pgTable, text, timestamp, varchar, integer, bigint, index`; add `smallint, numeric, primaryKey` to it):
```ts
export const feeEvents = pgTable("fee_events", {
  chainId: integer("chain_id").notNull(),
  txHash: varchar("tx_hash", { length: 66 }).notNull(),
  logIndex: integer("log_index").notNull(),
  leg: smallint("leg").notNull().default(0),
  blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
  blockTime: timestamp("block_time", { withTimezone: true }).notNull(),
  tokenAddress: varchar("token_address", { length: 42 }),
  protocol: varchar("protocol", { length: 10 }).notNull(),
  source: varchar("source", { length: 24 }).notNull(),
  role: varchar("role", { length: 16 }).notNull(),
  slotIndex: smallint("slot_index"),
  recipient: varchar("recipient", { length: 42 }).notNull(),
  feeToken: varchar("fee_token", { length: 42 }).notNull(),
  amountRaw: numeric("amount_raw").notNull(),
  decimals: smallint("decimals").notNull(),
  priceUsd: numeric("price_usd"),
  usdAtEarn: numeric("usd_at_earn"),
  pricedAt: timestamp("priced_at", { withTimezone: true }),
  insertedAt: timestamp("inserted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.chainId, t.txHash, t.logIndex, t.leg] }) }));
```
In `deployedTokens`, directly under `dopplerCollectedRevenueUsd` (line 180), add:
```ts
  // Gross fees generated by this token, USD at earn time, from fee_events (lib/fees/pricePass.ts).
  feesGeneratedUsd: text("fees_generated_usd"),
```
The other new tables are accessed only through raw SQL in `lib/fees/store.ts`, so they need no drizzle mirror (YAGNI).

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors. Compare against `git stash`-free baseline: run it once before the edit and diff the error count.

- [ ] **Step 5: Commit**
```bash
git add db/migrations/0022_fee_events.sql scripts/run-migration-0022.mjs db/schema.ts
git commit -m "feat(fees): fee_events ledger schema + views (additive migration 0022)"
```

---

### Task 2: Config, ABIs and types

**Files:**
- Create: `lib/fees/config.ts`, `lib/fees/abi.ts`, `lib/fees/types.ts`
- Test: `lib/fees/__tests__/config.test.ts`

**Interfaces:**
- Produces:
  - `CLANKER_FEE_CHAINS: ClankerChainFeeConfig[]`, `getClankerFeeChain(chainId)`
  - `MINI_TOKEN`, `MINI_KNOWN_OWNERS`, `REORG_OVERLAP`, `platformWallet(): string`, `LLAMA_CHAIN_KEY: Record<number,string>`
  - ABIs: `CLAIMED_REWARDS`, `FEES_SWAPPED`, `STORE_TOKENS`, `REWARD_RECIPIENT_UPDATED`, `CLAIM_TOKENS`, `CLAIM_TOKENS_PERMISSIONED`, `WETH_TRANSFER`, `DOPPLER_COLLECT`, `LOCKER_EVENTS_ABI`, `LOCKER_READ_ABI`, `FEE_LOCKER_READ_ABI`, `ERC20_DECIMALS_ABI`
  - Types (in `types.ts`): `Role`, `FeeEventRow`, `FlowRow`, `RecipientUpdate`

- [ ] **Step 1: Write the failing test**

`lib/fees/__tests__/config.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { CLANKER_FEE_CHAINS, getClankerFeeChain, MINI_KNOWN_OWNERS, platformWallet } from "../config";
import { STORE_TOKENS, CLAIMED_REWARDS } from "../abi";
import { toEventSelector } from "viem";

describe("fee config", () => {
  const saved = process.env.ADMIN_WALLET_ADDRESS;
  afterEach(() => { process.env.ADMIN_WALLET_ADDRESS = saved; });

  it("covers base, robinhood, arbitrum with lowercase addresses", () => {
    expect(CLANKER_FEE_CHAINS.map((c) => c.chainId).sort()).toEqual([4663, 8453, 42161]);
    for (const c of CLANKER_FEE_CHAINS) {
      for (const a of [c.feeLocker, ...c.lockers]) expect(a).toMatch(/^0x[0-9a-f]{40}$/);
      expect(c.chunkSize <= BigInt(10000)).toBe(true);
    }
    expect(getClankerFeeChain(8453).lockers).toContain("0x63d2dfea64b3433f4071a98665bcd7ca14d93496");
  });

  it("knows all three historical MINI owners", () => {
    expect(MINI_KNOWN_OWNERS).toEqual([
      "0x749565c3e1e96d7944680e684e005ca20e0bdab3",
      "0x99bea6c1a39810855a4e5222fd8d874fd10c4b61",
      "0x7c0460aaf5d6dda08acd3e9161ee2bac75a87090",
    ]);
  });

  it("requires a valid platform wallet", () => {
    process.env.ADMIN_WALLET_ADDRESS = "0xc8A889577446153e28D42254B75238Ae31EC7D57";
    expect(platformWallet()).toBe("0xc8a889577446153e28d42254b75238ae31ec7d57");
    process.env.ADMIN_WALLET_ADDRESS = "nope";
    expect(() => platformWallet()).toThrow(/ADMIN_WALLET_ADDRESS/);
  });

  it("uses the onchain-verified topic0s", () => {
    expect(toEventSelector(STORE_TOKENS)).toBe("0xadf5da7301d0edbace5767201c524369b56f4040e2eafc873897493fc466e35d");
    expect(toEventSelector(CLAIMED_REWARDS)).toBe("0x21d15f71483b597e8f0009e83b90b2117f6f98c185d7173857dddcae5eb8546a");
  });
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run lib/fees/__tests__/config.test.ts`
Expected: FAIL, cannot resolve `../config`.

- [ ] **Step 3: Implement**

`lib/fees/types.ts`:
```ts
export type Role = "platform" | "creator" | "mini_buyback" | "referrer" | "gross" | "mini_owner";
export type FeeSource = "clanker_feelocker" | "doppler_collect" | "rehype_hook";

export interface FeeEventRow {
  chainId: number;
  txHash: string;
  logIndex: number;
  leg: number;
  blockNumber: bigint;
  blockTime: Date;
  tokenAddress: string | null;
  protocol: "clanker" | "doppler";
  source: FeeSource;
  role: Role;
  slotIndex: number | null;
  recipient: string;
  feeToken: string;
  amountRaw: bigint;
  decimals: number;
}

export interface FlowRow {
  chainId: number;
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  kind: "deposit" | "claim";
  sender: string | null;
  feeOwner: string;
  feeToken: string;
  amountRaw: bigint;
}

export interface RecipientUpdate {
  chainId: number;
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  locker: string;
  tokenAddress: string;
  rewardIndex: number;
  oldRecipient: string;
  newRecipient: string;
}
```

`lib/fees/abi.ts`:
```ts
import { parseAbi, parseAbiItem } from "viem";

// Verified against deployed Clanker v4 sources on Base/Robinhood/Arbitrum (2026-09-30).
export const CLAIMED_REWARDS = parseAbiItem(
  "event ClaimedRewards(address indexed token, uint256 amount0, uint256 amount1, uint256[] rewards0, uint256[] rewards1)",
);
export const FEES_SWAPPED = parseAbiItem(
  "event FeesSwapped(address indexed token, address indexed rewardToken, uint256 amountSwapped, address indexed swappedToken, uint256 amountOut)",
);
export const REWARD_RECIPIENT_UPDATED = parseAbiItem(
  "event RewardRecipientUpdated(address indexed token, uint256 indexed rewardIndex, address oldRecipient, address newRecipient)",
);
export const STORE_TOKENS = parseAbiItem(
  "event StoreTokens(address indexed sender, address indexed feeOwner, address indexed token, uint256 balance, uint256 amount)",
);
export const CLAIM_TOKENS = parseAbiItem(
  "event ClaimTokens(address indexed feeOwner, address indexed token, uint256 amountClaimed)",
);
export const CLAIM_TOKENS_PERMISSIONED = parseAbiItem(
  "event ClaimTokensPermissioned(address indexed feeOwner, address indexed token, address recipient, uint256 amountClaimed)",
);
export const WETH_TRANSFER = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);
export const DOPPLER_COLLECT = parseAbiItem(
  "event Collect(bytes32 indexed poolId, uint256 fees0, uint256 fees1)",
);

export const LOCKER_EVENTS_ABI = [CLAIMED_REWARDS, FEES_SWAPPED, STORE_TOKENS] as const;

export const LOCKER_READ_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct TokenRewardInfo { address token; PoolKey poolKey; uint256 positionId; uint256 numPositions; uint16[] rewardBps; address[] rewardAdmins; address[] rewardRecipients; }",
  "function tokenRewards(address token) view returns (TokenRewardInfo)",
]);
export const FEE_LOCKER_READ_ABI = parseAbi([
  "function availableFees(address feeOwner, address token) view returns (uint256)",
]);
export const ERC20_DECIMALS_ABI = parseAbi(["function decimals() view returns (uint8)"]);
```

`lib/fees/config.ts`:
```ts
export const MINI_TOKEN = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
// MINI's Clanker reward recipient history on the legacy Base locker (RewardRecipientUpdated,
// blocks 38,675,864 and 38,688,625). Seeded because the first owner predates any update event.
export const MINI_KNOWN_OWNERS = [
  "0x749565c3e1e96d7944680e684e005ca20e0bdab3",
  "0x99bea6c1a39810855a4e5222fd8d874fd10c4b61",
  "0x7c0460aaf5d6dda08acd3e9161ee2bac75a87090",
];
export const REORG_OVERLAP = BigInt(50);

export interface ClankerChainFeeConfig {
  chainId: number;
  feeLocker: string;
  lockers: string[]; // every LpLocker version our tokens use (lowercase)
  startBlock: bigint;
  chunkSize: bigint;
  confirmations: bigint;
}

export const CLANKER_FEE_CHAINS: ClankerChainFeeConfig[] = [
  {
    chainId: 8453,
    feeLocker: "0xf3622742b1e446d92e45e22923ef11c2fcd55d68",
    lockers: ["0x63d2dfea64b3433f4071a98665bcd7ca14d93496", "0xffa37784d619f228d8b379d287a4d7282e500762"],
    startBlock: BigInt(31526701), // FeeLocker deploy (covers MINI from launch)
    chunkSize: BigInt(10000),
    confirmations: BigInt(30),
  },
  {
    chainId: 4663,
    feeLocker: "0x88db2340be5991b2b5fca2baee39b5ce048cd70c",
    lockers: ["0x290f735f63824bb5836cde24a35f5103a5b5bc99", "0xe4910b09709423afafd995dd76d8a81cf9134a09"],
    startBlock: BigInt(4570738), // FeeLocker deploy
    chunkSize: BigInt(10000),
    confirmations: BigInt(30),
  },
  {
    chainId: 42161,
    feeLocker: "0x92c0dcbaba17b0f5f3a7537da82c0f80520e4df6",
    lockers: ["0xf3622742b1e446d92e45e22923ef11c2fcd55d68"],
    // First tokens.fun Arbitrum launch is 493,810,973. Reconciliation fails loudly if an
    // owner had earlier deposits here; if so, lower this to the FeeLocker deploy (356,369,358).
    startBlock: BigInt(493800000),
    chunkSize: BigInt(10000),
    confirmations: BigInt(120),
  },
];

export function getClankerFeeChain(chainId: number): ClankerChainFeeConfig {
  const c = CLANKER_FEE_CHAINS.find((x) => x.chainId === chainId);
  if (!c) throw new Error(`No Clanker fee config for chain ${chainId}`);
  return c;
}

export const LLAMA_CHAIN_KEY: Record<number, string> = { 8453: "base", 4663: "robinhood", 42161: "arbitrum" };

export function platformWallet(): string {
  const w = process.env.ADMIN_WALLET_ADDRESS;
  if (!w || !/^0x[0-9a-fA-F]{40}$/.test(w)) throw new Error("ADMIN_WALLET_ADDRESS missing or invalid");
  return w.toLowerCase();
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/config.test.ts`
Expected: 4 passed.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/config.ts lib/fees/abi.ts lib/fees/types.ts lib/fees/__tests__/config.test.ts
git commit -m "feat(fees): chain/locker config, verified event ABIs, shared types"
```

---

### Task 3: Receipt attribution (pure) with recorded fixtures

**Files:**
- Create: `scripts/fees/record-fixture.ts`, `lib/fees/attribution.ts`, `lib/fees/__tests__/fixtures/*.json`
- Test: `lib/fees/__tests__/attribution.test.ts`

**Interfaces:**
- Consumes: `LOCKER_EVENTS_ABI`, `CLAIMED_REWARDS` (Task 2)
- Produces:
```ts
export interface RawLog { address: string; topics: readonly string[]; data: string; logIndex: number }
export interface ClaimRef { locker: string; token: string; logIndex: number }
export interface TokenRewardConfig { recipients: string[]; currency0: string } // lowercase, recipients as of the claim
export interface AttributedDeposit { logIndex: number; claimLogIndex: number; locker: string; token: string; slot: number; feeOwner: string; feeToken: string; amount: bigint }
export class AttributionError extends Error {}
export function listClaims(logs: RawLog[], lockers: string[]): ClaimRef[]
export function attributeReceipt(logs: RawLog[], opts: { feeLocker: string; lockers: string[]; configFor: (c: ClaimRef) => TokenRewardConfig | null }): { deposits: AttributedDeposit[]; orphanDepositsFromUnknownSender: RawLog[] }
```

- [ ] **Step 1: Record the fixtures**

`scripts/fees/record-fixture.ts`:
```ts
import * as dotenv from "dotenv";
import { writeFileSync, mkdirSync } from "fs";
import { createPublicClient } from "viem";
import { chainTransport } from "../../lib/launch/chainRpc";
import { getChain } from "../../lib/chains/registry";
import { LOCKER_READ_ABI } from "../../lib/fees/abi";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// usage: npx tsx scripts/fees/record-fixture.ts <chainId> <txHash> <name>
async function main() {
  const [chainIdArg, hash, name] = process.argv.slice(2);
  const chainId = Number(chainIdArg);
  const client = createPublicClient({ chain: getChain(chainId).viemChain, transport: chainTransport(chainId) });
  const receipt = await client.getTransactionReceipt({ hash: hash as `0x${string}` });
  const tokens = new Map<string, { locker: string }>();
  for (const l of receipt.logs) {
    if (l.topics[0] === "0x21d15f71483b597e8f0009e83b90b2117f6f98c185d7173857dddcae5eb8546a") {
      tokens.set(("0x" + l.topics[1]!.slice(26)).toLowerCase(), { locker: l.address.toLowerCase() });
    }
  }
  const rewards: Record<string, { recipients: string[]; currency0: string }> = {};
  for (const [token, { locker }] of tokens) {
    const r = await client.readContract({ address: locker as `0x${string}`, abi: LOCKER_READ_ABI, functionName: "tokenRewards", args: [token as `0x${string}`] });
    rewards[token] = { recipients: r.rewardRecipients.map((a) => a.toLowerCase()), currency0: r.poolKey.currency0.toLowerCase() };
  }
  mkdirSync("lib/fees/__tests__/fixtures", { recursive: true });
  writeFileSync(
    `lib/fees/__tests__/fixtures/${name}.json`,
    JSON.stringify({ chainId, hash, logs: receipt.logs.map((l) => ({ address: l.address.toLowerCase(), topics: l.topics, data: l.data, logIndex: l.logIndex })), rewards }, null, 1),
  );
  console.log(`wrote ${name}: ${receipt.logs.length} logs, ${tokens.size} claimed tokens`);
}
main().catch((e) => { console.error(e); process.exit(1); });
```
Run (read-only RPC, no DB needed):
```bash
npx tsx scripts/fees/record-fixture.ts 8453 0x979001c616c6619864f486fedb684f11dd33d4fb77bef48856b3f4acac86d645 base-launch
npx tsx scripts/fees/record-fixture.ts 4663 0x27047cf5b6ae1dec0d581d78b0d9024792ffa31dba24ffee69b522f9d3135e7a rh-brick
npx tsx scripts/fees/record-fixture.ts 4663 0x0ce1f327ed447352388d11b31fbb390cc9ad7e9335374171c2b24775b955de81 rh-multi
npx tsx scripts/fees/record-fixture.ts 8453 0xa4806fc0f29b1e7544f695b0bf27f0264499fd7bd8e7390cf894a872aa0a8621 base-shared-addr
```
Expected: 4 files, and `rh-multi` reports `3 claimed tokens`.

- [ ] **Step 2: Write the failing tests**

`lib/fees/__tests__/attribution.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { attributeReceipt, listClaims, AttributionError, type RawLog } from "../attribution";
import launch from "./fixtures/base-launch.json";
import brick from "./fixtures/rh-brick.json";
import multi from "./fixtures/rh-multi.json";
import shared from "./fixtures/base-shared-addr.json";

const BASE = { feeLocker: "0xf3622742b1e446d92e45e22923ef11c2fcd55d68", lockers: ["0x63d2dfea64b3433f4071a98665bcd7ca14d93496", "0xffa37784d619f228d8b379d287a4d7282e500762"] };
const RH = { feeLocker: "0x88db2340be5991b2b5fca2baee39b5ce048cd70c", lockers: ["0x290f735f63824bb5836cde24a35f5103a5b5bc99", "0xe4910b09709423afafd995dd76d8a81cf9134a09"] };

type Fx = { logs: RawLog[]; rewards: Record<string, { recipients: string[]; currency0: string }> };
const run = (fx: Fx, chain: typeof BASE) =>
  attributeReceipt(fx.logs, { ...chain, configFor: (c) => fx.rewards[c.token] ?? null });
const sumBySlot = (deps: { token: string; slot: number; amount: bigint }[], token: string) =>
  deps.filter((d) => d.token === token).reduce<bigint[]>((acc, d) => { acc[d.slot] = (acc[d.slot] ?? BigInt(0)) + d.amount; return acc; }, []);

describe("attributeReceipt", () => {
  it("LAUNCH on Base: 6 deposits → slots 0/1/2 twice, 50/40/10", () => {
    const { deposits } = run(launch as Fx, BASE);
    expect(deposits.map((d) => d.slot)).toEqual([0, 1, 2, 0, 1, 2]);
    const token = deposits[0].token;
    expect(sumBySlot(deposits, token)).toEqual([BigInt("7600398108118470"), BigInt("6080318486494776"), BigInt("1520079621623695")]);
    expect(deposits[0].feeOwner).toBe("0xc8a889577446153e28d42254b75238ae31ec7d57");
  });

  it("BRICK on Robinhood (NVDA-paired) verifies against rewards arrays", () => {
    const { deposits } = run(brick as Fx, RH);
    const token = deposits[0].token;
    expect(sumBySlot(deposits, token)).toEqual([BigInt("15151575663025"), BigInt("12121260530419"), BigInt("3030315132607")]);
  });

  it("multi-token tx attributes each deposit to its own ClaimedRewards", () => {
    const fx = multi as Fx;
    const { deposits } = run(fx, RH);
    const claims = listClaims(fx.logs, RH.lockers);
    expect(new Set(deposits.map((d) => d.token)).size).toBe(claims.length);
    for (const d of deposits) {
      const claim = claims.find((c) => c.logIndex === d.claimLogIndex)!;
      expect(claim.token).toBe(d.token);
      expect(d.logIndex).toBeLessThan(d.claimLogIndex);
    }
  });

  it("same address in two slots still yields separate per-slot sums", () => {
    const { deposits } = run(shared as Fx, BASE);
    const token = deposits[0].token;
    expect(sumBySlot(deposits, token)).toEqual([BigInt("45754021521947"), BigInt("11438505380487")]);
  });

  it("skips tokens configFor rejects", () => {
    const { deposits } = attributeReceipt((launch as Fx).logs, { ...BASE, configFor: () => null });
    expect(deposits).toEqual([]);
  });

  it("throws when per-slot sums disagree with rewards arrays", () => {
    const fx = launch as Fx;
    const token = Object.keys(fx.rewards)[0];
    const bad = { ...fx.rewards[token], recipients: [...fx.rewards[token].recipients].reverse() };
    expect(() => attributeReceipt(fx.logs, { ...BASE, configFor: () => bad })).toThrow(AttributionError);
  });
});
```
Set `"resolveJsonModule": true` in `tsconfig.json` if it isn't already there. Check with `grep resolveJsonModule tsconfig.json`.

- [ ] **Step 3: Run the tests and confirm they fail**

Run: `npx vitest run lib/fees/__tests__/attribution.test.ts`
Expected: FAIL, cannot resolve `../attribution`.

- [ ] **Step 4: Implement**

`lib/fees/attribution.ts`:
```ts
import { decodeEventLog } from "viem";
import { LOCKER_EVENTS_ABI } from "./abi";

export interface RawLog { address: string; topics: readonly string[]; data: string; logIndex: number }
export interface ClaimRef { locker: string; token: string; logIndex: number }
export interface TokenRewardConfig { recipients: string[]; currency0: string }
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
): { deposits: AttributedDeposit[]; orphanDepositsFromUnknownSender: RawLog[] } {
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
  return { deposits, orphanDepositsFromUnknownSender: orphans };
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/attribution.test.ts`
Expected: 6 passed. If the LAUNCH slot sequence differs, the fixture is wrong. Re-check the tx hash; do not change the algorithm.

- [ ] **Step 6: Commit**
```bash
git add scripts/fees/record-fixture.ts lib/fees/attribution.ts lib/fees/__tests__/attribution.test.ts lib/fees/__tests__/fixtures tsconfig.json
git commit -m "feat(fees): onchain-verified Clanker deposit→slot attribution with recorded fixtures"
```

---

### Task 4: Recipients-at-block, roles, eligibility, chunking (pure)

**Files:**
- Create: `lib/fees/recipients.ts`
- Test: `lib/fees/__tests__/recipients.test.ts`

**Interfaces:**
- Consumes: `RecipientUpdate`, `Role` (Task 2), `MINI_TOKEN`
- Produces:
```ts
export function recipientsAt(current: string[], updates: RecipientUpdate[], block: bigint, logIndex: number): string[]
export function roleFor(token: string, slot: number): Role | null
export function isTrackedToken(token: string, recipientsAtClaim: string[], platform: string): boolean
export function chunkRanges(from: bigint, to: bigint, size: bigint): Array<[bigint, bigint]>
```

- [ ] **Step 1: Write the failing tests**

`lib/fees/__tests__/recipients.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { recipientsAt, roleFor, isTrackedToken, chunkRanges } from "../recipients";
import type { RecipientUpdate } from "../types";

const MINI = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
const A = "0x749565c3e1e96d7944680e684e005ca20e0bdab3";
const B = "0x99bea6c1a39810855a4e5222fd8d874fd10c4b61";
const C = "0x7c0460aaf5d6dda08acd3e9161ee2bac75a87090";
const PLATFORM = "0xc8a889577446153e28d42254b75238ae31ec7d57";
const upd = (block: number, old: string, next: string): RecipientUpdate => ({
  chainId: 8453, txHash: "0x" + block.toString(16), logIndex: 5, blockNumber: BigInt(block),
  locker: "0x63d2dfea64b3433f4071a98665bcd7ca14d93496", tokenAddress: MINI, rewardIndex: 0, oldRecipient: old, newRecipient: next,
});
const history = [upd(38675864, A, B), upd(38688625, B, C)];

describe("recipientsAt", () => {
  it("rewinds MINI's recipient history", () => {
    expect(recipientsAt([C], history, BigInt(38000000), 0)).toEqual([A]);
    expect(recipientsAt([C], history, BigInt(38680000), 0)).toEqual([B]);
    expect(recipientsAt([C], history, BigInt(40000000), 0)).toEqual([C]);
  });
  it("treats an update later in the same block as not yet applied", () => {
    expect(recipientsAt([C], history, BigInt(38688625), 1)).toEqual([B]);
    expect(recipientsAt([C], history, BigInt(38688625), 9)).toEqual([C]);
  });
});

describe("roleFor", () => {
  it("maps slots by index, MINI always mini_owner", () => {
    expect([0, 1, 2, 3].map((s) => roleFor("0xabc", s))).toEqual(["platform", "creator", "mini_buyback", "referrer"]);
    expect(roleFor("0xabc", 4)).toBeNull();
    expect(roleFor(MINI, 0)).toBe("mini_owner");
  });
});

describe("isTrackedToken", () => {
  it("tracks MINI and any token whose slot 0 is the platform wallet, nothing else", () => {
    expect(isTrackedToken(MINI, [C], PLATFORM)).toBe(true);
    expect(isTrackedToken("0xdead", [PLATFORM, "0x1", "0x2"], PLATFORM)).toBe(true);
    expect(isTrackedToken("0xdead", ["0x1", C], PLATFORM)).toBe(false); // third-party token paying 0x7c04
  });
});

describe("chunkRanges", () => {
  it("covers [from,to] inclusively without overlap", () => {
    expect(chunkRanges(BigInt(0), BigInt(25), BigInt(10))).toEqual([[BigInt(0), BigInt(9)], [BigInt(10), BigInt(19)], [BigInt(20), BigInt(25)]]);
    expect(chunkRanges(BigInt(5), BigInt(4), BigInt(10))).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run lib/fees/__tests__/recipients.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/recipients.ts`:
```ts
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

export function isTrackedToken(token: string, recipientsAtClaim: string[], platform: string): boolean {
  if (token.toLowerCase() === MINI_TOKEN) return true;
  return (recipientsAtClaim[0] ?? "").toLowerCase() === platform.toLowerCase();
}

export function chunkRanges(from: bigint, to: bigint, size: bigint): Array<[bigint, bigint]> {
  const out: Array<[bigint, bigint]> = [];
  for (let a = from; a <= to; a += size) {
    const b = a + size - BigInt(1);
    out.push([a, b > to ? to : b]);
  }
  return out;
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/recipients.test.ts`
Expected: 6 passed.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/recipients.ts lib/fees/__tests__/recipients.test.ts
git commit -m "feat(fees): recipient history rewind, slot roles, eligibility, chunking"
```

---

### Task 5: Pricing client (pure, injected fetch)

**Files:**
- Create: `lib/fees/pricing.ts`
- Test: `lib/fees/__tests__/pricing.test.ts`

**Interfaces:**
- Produces:
```ts
export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export function dayNoonUnix(day: string): number
export async function fetchDailyPrice(fetchFn: FetchLike, chainKey: string, token: string, day: string): Promise<number | null>
export function usdAtEarn(amountRaw: bigint, decimals: number, priceUsd: number): number
```

- [ ] **Step 1: Write the failing tests**

`lib/fees/__tests__/pricing.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
import { dayNoonUnix, fetchDailyPrice, usdAtEarn } from "../pricing";

describe("pricing", () => {
  it("uses 12:00 UTC of the day", () => {
    expect(dayNoonUnix("2026-09-01")).toBe(Date.UTC(2026, 8, 1, 12) / 1000);
  });

  it("calls DefiLlama historical with searchWidth and returns the price", async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "base:0x4200000000000000000000000000000000000006": { price: 2500.5 } } }) }));
    const p = await fetchDailyPrice(f, "base", "0x4200000000000000000000000000000000000006", "2026-09-01");
    expect(p).toBe(2500.5);
    expect(f).toHaveBeenCalledWith(`https://coins.llama.fi/prices/historical/${Date.UTC(2026, 8, 1, 12) / 1000}/base:0x4200000000000000000000000000000000000006?searchWidth=12h`);
  });

  it("returns null (never 0) when no price exists", async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: {} }) }));
    expect(await fetchDailyPrice(f, "base", "0xabc", "2026-09-01")).toBeNull();
    const z = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "base:0xabc": { price: 0 } } }) }));
    expect(await fetchDailyPrice(z, "base", "0xabc", "2026-09-01")).toBeNull();
  });

  it("throws on HTTP errors so the run retries later instead of recording 'no price'", async () => {
    const f = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
    await expect(fetchDailyPrice(f, "base", "0xabc", "2026-09-01")).rejects.toThrow(/429/);
  });

  it("converts raw amounts with decimals", () => {
    expect(usdAtEarn(BigInt("1500000000000000000"), 18, 2000)).toBeCloseTo(3000, 6);
    expect(usdAtEarn(BigInt("2500000"), 6, 1)).toBeCloseTo(2.5, 9);
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run lib/fees/__tests__/pricing.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/pricing.ts`:
```ts
import { formatUnits } from "viem";

export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function dayNoonUnix(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d, 12) / 1000;
}

/** DefiLlama historical price for `token` on `day` (UTC). null = no price; throws on HTTP failure. */
export async function fetchDailyPrice(fetchFn: FetchLike, chainKey: string, token: string, day: string): Promise<number | null> {
  const key = `${chainKey}:${token.toLowerCase()}`;
  const res = await fetchFn(`https://coins.llama.fi/prices/historical/${dayNoonUnix(day)}/${key}?searchWidth=12h`);
  if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status} for ${key} ${day}`);
  const body = (await res.json()) as { coins?: Record<string, { price?: number }> };
  const coin = Object.entries(body.coins ?? {}).find(([k]) => k.toLowerCase() === key)?.[1];
  const price = coin?.price;
  return typeof price === "number" && price > 0 ? price : null;
}

export function usdAtEarn(amountRaw: bigint, decimals: number, priceUsd: number): number {
  return Number(formatUnits(amountRaw, decimals)) * priceUsd;
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/pricing.test.ts`
Expected: 5 passed.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/pricing.ts lib/fees/__tests__/pricing.test.ts
git commit -m "feat(fees): DefiLlama earn-day pricing, null when unpriced"
```

---

### Task 6: Store (DB access for the indexer)

**Files:**
- Create: `lib/fees/store.ts`
- Test: `lib/fees/__tests__/store.test.ts`

**Interfaces:**
- Consumes: `FeeEventRow`, `FlowRow`, `RecipientUpdate` (Task 2)
- Produces: an injectable `FeeStore` interface. The default implementation is `createDbFeeStore()` over `@/db`. Tests and the indexer use this interface only.
```ts
export interface FlowTotal { feeOwner: string; feeToken: string; deposited: bigint; claimed: bigint }
export interface FeeStore {
  getCursor(chainId: number, stream: string): Promise<bigint | null>;
  setCursor(chainId: number, stream: string, block: bigint): Promise<void>;
  insertRecipientUpdates(rows: RecipientUpdate[]): Promise<void>;
  getRecipientUpdates(chainId: number, token: string): Promise<RecipientUpdate[]>;
  getKnownOwnerSet(chainId: number): Promise<string[]>; // distinct new_recipient values for MINI updates
  insertFlows(rows: FlowRow[]): Promise<void>;
  sumFlows(chainId: number, upToBlock: bigint): Promise<FlowTotal[]>;
  insertFeeEvents(rows: FeeEventRow[]): Promise<void>;
  getDecimals(chainId: number, token: string): Promise<number | null>;
  setDecimals(chainId: number, token: string, decimals: number): Promise<void>;
  recordReconciliation(r: { chainId: number; headBlock: bigint; feeOwner: string; feeToken: string; expected: bigint; onchain: bigint; ok: boolean }): Promise<void>;
  listUnpricedKeys(limit: number): Promise<Array<{ chainId: number; token: string; day: string }>>;
  getPrice(chainId: number, token: string, day: string): Promise<{ price: number | null; fetchedAt: Date } | undefined>;
  upsertPrice(chainId: number, token: string, day: string, price: number | null, source: string): Promise<void>;
  applyPrices(): Promise<number>; // rows priced
  refreshTokenFeeCache(): Promise<number>; // deployed_tokens rows updated
  listDopplerTokens(): Promise<Array<{ tokenAddress: string; poolId: string; pairedToken: string; blockNumber: bigint | null }>>;
}
export function createDbFeeStore(): FeeStore
export function toFeeEventValues(r: FeeEventRow): unknown[] // exported for tests
```

- [ ] **Step 1: Write the failing test** (pure row mapping; the SQL is exercised in the Task 12 shadow run)

`lib/fees/__tests__/store.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { toFeeEventValues } from "../store";

describe("toFeeEventValues", () => {
  it("lowercases addresses and serialises bigints as decimal strings", () => {
    const v = toFeeEventValues({
      chainId: 8453, txHash: "0xABC", logIndex: 3, leg: 0, blockNumber: BigInt(123), blockTime: new Date("2026-09-01T00:00:00Z"),
      tokenAddress: "0xTOKEN", protocol: "clanker", source: "clanker_feelocker", role: "platform", slotIndex: 0,
      recipient: "0xREC", feeToken: "0xWETH", amountRaw: BigInt("7380715705765407"), decimals: 18,
    });
    expect(v).toEqual([8453, "0xabc", 3, 0, "123", "2026-09-01T00:00:00.000Z", "0xtoken", "clanker", "clanker_feelocker", "platform", 0, "0xrec", "0xweth", "7380715705765407", 18]);
  });
  it("keeps a null token address null", () => {
    const v = toFeeEventValues({
      chainId: 8453, txHash: "0x1", logIndex: 1, leg: 0, blockNumber: BigInt(1), blockTime: new Date(0),
      tokenAddress: null, protocol: "doppler", source: "rehype_hook", role: "platform", slotIndex: null,
      recipient: "0x2", feeToken: "0x3", amountRaw: BigInt(1), decimals: 18,
    });
    expect(v[6]).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run lib/fees/__tests__/store.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/store.ts`:
```ts
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "./types";
import { MINI_TOKEN } from "./config";

export interface FlowTotal { feeOwner: string; feeToken: string; deposited: bigint; claimed: bigint }
export interface FeeStore { /* exactly as in the Interfaces block above */
  getCursor(chainId: number, stream: string): Promise<bigint | null>;
  setCursor(chainId: number, stream: string, block: bigint): Promise<void>;
  insertRecipientUpdates(rows: RecipientUpdate[]): Promise<void>;
  getRecipientUpdates(chainId: number, token: string): Promise<RecipientUpdate[]>;
  getKnownOwnerSet(chainId: number): Promise<string[]>;
  insertFlows(rows: FlowRow[]): Promise<void>;
  sumFlows(chainId: number, upToBlock: bigint): Promise<FlowTotal[]>;
  insertFeeEvents(rows: FeeEventRow[]): Promise<void>;
  getDecimals(chainId: number, token: string): Promise<number | null>;
  setDecimals(chainId: number, token: string, decimals: number): Promise<void>;
  recordReconciliation(r: { chainId: number; headBlock: bigint; feeOwner: string; feeToken: string; expected: bigint; onchain: bigint; ok: boolean }): Promise<void>;
  listUnpricedKeys(limit: number): Promise<Array<{ chainId: number; token: string; day: string }>>;
  getPrice(chainId: number, token: string, day: string): Promise<{ price: number | null; fetchedAt: Date } | undefined>;
  upsertPrice(chainId: number, token: string, day: string, price: number | null, source: string): Promise<void>;
  applyPrices(): Promise<number>;
  refreshTokenFeeCache(): Promise<number>;
  listDopplerTokens(): Promise<Array<{ tokenAddress: string; poolId: string; pairedToken: string; blockNumber: bigint | null }>>;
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
      const r = rows(await db.execute(sql`SELECT * FROM fee_recipient_updates WHERE chain_id = ${chainId} AND token_address = ${lc(token)}`));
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
    async listUnpricedKeys(limit) {
      const r = rows(await db.execute(sql`SELECT DISTINCT chain_id, fee_token, to_char((block_time AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day
        FROM fee_events WHERE price_usd IS NULL LIMIT ${limit}`));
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
    async listDopplerTokens() {
      const r = rows(await db.execute(sql`SELECT token_address, pool_id, paired_token, block_number FROM deployed_tokens
        WHERE protocol = 'doppler' AND chain_id = 8453 AND pool_id IS NOT NULL AND lower(token_address) <> ${MINI_TOKEN}`));
      return r.map((x) => ({ tokenAddress: String(x.token_address), poolId: String(x.pool_id), pairedToken: String(x.paired_token ?? "0x4200000000000000000000000000000000000006"), blockNumber: x.block_number == null ? null : BigInt(String(x.block_number)) }));
    },
  };
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run lib/fees/__tests__/store.test.ts && npx tsc --noEmit`
Expected: 2 passed; no new type errors.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/store.ts lib/fees/__tests__/store.test.ts
git commit -m "feat(fees): FeeStore (idempotent inserts, cursors, price apply, token cache)"
```

---

### Task 7: Clanker chain indexer

**Files:**
- Create: `lib/fees/clankerIndexer.ts`
- Test: `lib/fees/__tests__/clankerIndexer.test.ts` (with an in-memory `FeeStore` and a fake client built from the fixtures)

**Interfaces:**
- Consumes: Tasks 2–4 and 6.
- Produces:
```ts
export interface IndexerClient {
  getBlockNumber(): Promise<bigint>;
  getLogs(args: { address: `0x${string}` | `0x${string}`[]; event: unknown; args?: Record<string, unknown>; fromBlock: bigint; toBlock: bigint }): Promise<Array<{ address: string; topics: readonly string[]; data: string; logIndex: number; transactionHash: string; blockNumber: bigint; args: Record<string, unknown> }>>;
  getTransactionReceipt(args: { hash: `0x${string}` }): Promise<{ logs: Array<{ address: string; topics: readonly string[]; data: string; logIndex: number }>; blockNumber: bigint }>;
  getBlock(args: { blockNumber: bigint }): Promise<{ timestamp: bigint }>;
  readContract(args: { address: `0x${string}`; abi: unknown; functionName: string; args?: unknown[]; blockNumber?: bigint }): Promise<unknown>;
}
export interface ClankerIndexResult { chainId: number; from: bigint | null; head: bigint; events: number; deposits: number; claims: number }
export class UnknownLockerError extends Error {}
export async function indexClankerChain(client: IndexerClient, cfg: ClankerChainFeeConfig, store: FeeStore, platform: string): Promise<ClankerIndexResult>
```
- Behaviour:
  - **Phase A (stream `clanker_recipients`):** scans `RewardRecipientUpdated` on all `cfg.lockers` up to head.
  - **Phase B (stream `clanker_flows`):** scans `StoreTokens`, `ClaimTokens` and `ClaimTokensPermissioned` on `cfg.feeLocker`, filtered by `feeOwner ∈ owners`, where owners = `[platform, ...MINI_KNOWN_OWNERS (chain 8453 only), ...store.getKnownOwnerSet]`.
  - Phase B then inserts flows, attributes every receipt with a deposit, inserts events, and advances the cursor per chunk.
  - Phase A always reaches head before Phase B starts, so `recipientsAt` sees every later update.

- [ ] **Step 1: Write the failing tests**

`lib/fees/__tests__/clankerIndexer.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { indexClankerChain, UnknownLockerError, type IndexerClient } from "../clankerIndexer";
import type { FeeStore, FlowTotal } from "../store";
import type { FeeEventRow, FlowRow, RecipientUpdate } from "../types";
import { getClankerFeeChain } from "../config";
import { encodeEventTopics, encodeAbiParameters } from "viem";
import { STORE_TOKENS } from "../abi";
import launch from "./fixtures/base-launch.json";

const PLATFORM = "0xc8a889577446153e28d42254b75238ae31ec7d57";
const TX = "0x979001c616c6619864f486fedb684f11dd33d4fb77bef48856b3f4acac86d645";

function memStore(): FeeStore & { events: FeeEventRow[]; flows: FlowRow[]; cursors: Map<string, bigint> } {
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
    async upsertPrice() {}, async applyPrices() { return 0; }, async refreshTokenFeeCache() { return 0; }, async listDopplerTokens() { return []; },
  };
}

function fakeClient(opts: { rewards: Record<string, { recipients: string[]; currency0: string }>; logs: typeof launch.logs; block: bigint }): IndexerClient {
  const storeLogs = opts.logs.filter((l) => l.topics[0] === "0xadf5da7301d0edbace5767201c524369b56f4040e2eafc873897493fc466e35d");
  return {
    async getBlockNumber() { return opts.block + BigInt(100); },
    async getLogs({ event, fromBlock, toBlock }) {
      if (event !== STORE_TOKENS || opts.block < fromBlock || opts.block > toBlock) return [];
      return storeLogs.map((l) => ({ ...l, transactionHash: TX, blockNumber: opts.block, args: {
        sender: "0x" + l.topics[1].slice(26), feeOwner: "0x" + l.topics[2].slice(26), token: "0x" + l.topics[3].slice(26),
        amount: BigInt("0x" + l.data.slice(66, 130)) } }));
    },
    async getTransactionReceipt() { return { logs: opts.logs, blockNumber: opts.block }; },
    async getBlock() { return { timestamp: BigInt(1_780_000_000) }; },
    async readContract({ functionName, args }) {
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
    const res = await indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfg, store, PLATFORM);
    expect(res.events).toBe(6);
    expect(store.events.map((e) => e.role)).toEqual(["platform", "creator", "mini_buyback", "platform", "creator", "mini_buyback"]);
    const platformWei = store.events.filter((e) => e.role === "platform").reduce((s, e) => s + e.amountRaw, BigInt(0));
    expect(platformWei).toBe(BigInt("7600398108118470"));
    expect(store.events.every((e) => e.protocol === "clanker" && e.source === "clanker_feelocker")).toBe(true);
  });

  it("is idempotent across a re-run over the same range", async () => {
    const store = memStore();
    const client = fakeClient({ rewards: launch.rewards, logs: launch.logs, block });
    await indexClankerChain(client, cfg, store, PLATFORM);
    store.cursors.clear();
    await indexClankerChain(client, cfg, store, PLATFORM);
    expect(store.events.length).toBe(6);
  });

  it("ignores tokens whose slot 0 is not the platform wallet", async () => {
    const store = memStore();
    const token = Object.keys(launch.rewards)[0];
    const rewards = { [token]: { ...launch.rewards[token as keyof typeof launch.rewards], recipients: ["0x0000000000000000000000000000000000000001", ...launch.rewards[token as keyof typeof launch.rewards].recipients.slice(1)] } };
    const res = await indexClankerChain(fakeClient({ rewards, logs: launch.logs, block }), cfg, store, PLATFORM);
    expect(res.events).toBe(0);
  });

  it("fails loudly on a deposit to the platform wallet from an unknown locker", async () => {
    const store = memStore();
    const cfgNoLockers = { ...cfg, lockers: ["0x0000000000000000000000000000000000000abc"] };
    await expect(indexClankerChain(fakeClient({ rewards: launch.rewards, logs: launch.logs, block }), cfgNoLockers, store, PLATFORM)).rejects.toThrow(UnknownLockerError);
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run lib/fees/__tests__/clankerIndexer.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/clankerIndexer.ts`:
```ts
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

const hex = (s: string) => s.toLowerCase() as `0x${string}`;

function startFrom(cursor: bigint | null, cfg: ClankerChainFeeConfig): bigint {
  if (cursor == null) return cfg.startBlock;
  const f = cursor + BigInt(1) - REORG_OVERLAP;
  return f < cfg.startBlock ? cfg.startBlock : f;
}

export async function indexClankerChain(client: IndexerClient, cfg: ClankerChainFeeConfig, store: FeeStore, platform: string): Promise<ClankerIndexResult> {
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
      const r = (await client.readContract({ address: hex(locker), abi: LOCKER_READ_ABI, functionName: "tokenRewards", args: [hex(token)] })) as { rewardRecipients: string[]; poolKey: { currency0: string } };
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
      const { deposits: attributed } = attributeReceipt(receipt.logs, { feeLocker: cfg.feeLocker, lockers: cfg.lockers, configFor: (c) => configs.get(c.logIndex) ?? null });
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
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/clankerIndexer.test.ts`
Expected: 4 passed.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/clankerIndexer.ts lib/fees/__tests__/clankerIndexer.test.ts
git commit -m "feat(fees): per-chain Clanker indexer (recipient history, flows, slot attribution)"
```

---

### Task 8: Legacy Doppler indexer

**Files:**
- Create: `lib/fees/dopplerIndexer.ts`
- Test: `lib/fees/__tests__/dopplerIndexer.test.ts`

**Interfaces:**
- Consumes: `IndexerClient` (Task 7), `FeeStore`, `WETH_TRANSFER`, `DOPPLER_COLLECT`, `chunkRanges`, `getCollectEventContractCandidates()` and `DOPPLER_CONTRACTS` (existing: `lib/doppler-fee-revenue.ts`, `lib/contracts/dopplerContracts.ts`).
- Produces:
```ts
export function dopplerCollectRows(log: { transactionHash: string; logIndex: number; blockNumber: bigint; args: { poolId: string; fees0: bigint; fees1: bigint } }, token: { tokenAddress: string; pairedToken: string }, blockTime: Date): FeeEventRow[]
export async function indexDoppler(client: IndexerClient, store: FeeStore, opts: { treasury: string; feeContracts: string[]; chunkSize: bigint; confirmations: bigint }): Promise<{ from: bigint | null; head: bigint; events: number }>
```
- **Rows produced:**
  - A Rehype/hook fee (WETH `Transfer` from a Doppler fee contract to the treasury) becomes `role 'platform'`, `source 'rehype_hook'`, `token_address NULL`.
  - A `Collect` becomes two legs, `role 'gross'`, `source 'doppler_collect'`: leg 0 = fees0 in `currency0 = min(token, paired)` and leg 1 = fees1 in `currency1 = max(token, paired)`. Zero legs are skipped.
- **Start block** is the minimum `block_number` of Doppler tokens. Stream `doppler`, Base only.

- [ ] **Step 1: Write the failing test**

`lib/fees/__tests__/dopplerIndexer.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/doppler-fee-revenue", () => ({ getCollectEventContractCandidates: () => [] }));
import { dopplerCollectRows } from "../dopplerIndexer";

describe("dopplerCollectRows", () => {
  const t = new Date("2026-07-01T00:00:00Z");
  const log = { transactionHash: "0xAA", logIndex: 7, blockNumber: BigInt(1), args: { poolId: "0xpool", fees0: BigInt(5), fees1: BigInt(0) } };

  it("orders currencies by address and skips zero legs", () => {
    const rows = dopplerCollectRows(log, { tokenAddress: "0xBBBB000000000000000000000000000000000000", pairedToken: "0x4200000000000000000000000000000000000006" }, t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ leg: 0, role: "gross", source: "doppler_collect", protocol: "doppler", feeToken: "0x4200000000000000000000000000000000000006", amountRaw: BigInt(5), tokenAddress: "0xbbbb000000000000000000000000000000000000" });
  });

  it("puts fees1 on leg 1 in the higher address", () => {
    const rows = dopplerCollectRows({ ...log, args: { ...log.args, fees0: BigInt(0), fees1: BigInt(9) } }, { tokenAddress: "0x1111000000000000000000000000000000000000", pairedToken: "0x4200000000000000000000000000000000000006" }, t);
    expect(rows[0]).toMatchObject({ leg: 1, feeToken: "0x4200000000000000000000000000000000000006", amountRaw: BigInt(9) });
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run lib/fees/__tests__/dopplerIndexer.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/dopplerIndexer.ts`:
```ts
import { DOPPLER_COLLECT, WETH_TRANSFER } from "./abi";
import { REORG_OVERLAP } from "./config";
import { chunkRanges } from "./recipients";
import type { IndexerClient } from "./clankerIndexer";
import type { FeeStore } from "./store";
import type { FeeEventRow } from "./types";

const WETH_BASE = "0x4200000000000000000000000000000000000006";

export function dopplerCollectRows(
  log: { transactionHash: string; logIndex: number; blockNumber: bigint; args: { poolId: string; fees0: bigint; fees1: bigint } },
  token: { tokenAddress: string; pairedToken: string },
  blockTime: Date,
): FeeEventRow[] {
  const a = token.tokenAddress.toLowerCase(), p = token.pairedToken.toLowerCase();
  const [c0, c1] = a < p ? [a, p] : [p, a];
  const base = { chainId: 8453, txHash: log.transactionHash.toLowerCase(), logIndex: log.logIndex, blockNumber: log.blockNumber, blockTime,
    tokenAddress: a, protocol: "doppler" as const, source: "doppler_collect" as const, role: "gross" as const, slotIndex: null, recipient: "0x0000000000000000000000000000000000000000", decimals: 18 };
  const out: FeeEventRow[] = [];
  if (log.args.fees0 > BigInt(0)) out.push({ ...base, leg: 0, feeToken: c0, amountRaw: log.args.fees0 });
  if (log.args.fees1 > BigInt(0)) out.push({ ...base, leg: 1, feeToken: c1, amountRaw: log.args.fees1 });
  return out;
}

export async function indexDoppler(
  client: IndexerClient, store: FeeStore,
  opts: { treasury: string; feeContracts: string[]; chunkSize: bigint; confirmations: bigint },
): Promise<{ from: bigint | null; head: bigint; events: number }> {
  const tokens = await store.listDopplerTokens();
  const byPool = new Map(tokens.map((t) => [t.poolId.toLowerCase(), t]));
  const minBlock = tokens.reduce<bigint | null>((m, t) => (t.blockNumber != null && (m == null || t.blockNumber < m) ? t.blockNumber : m), null);
  const head = (await client.getBlockNumber()) - opts.confirmations;
  if (minBlock == null) return { from: null, head, events: 0 };
  const cursor = await store.getCursor(8453, "doppler");
  const from = cursor == null ? minBlock : cursor + BigInt(1) - REORG_OVERLAP;
  const times = new Map<bigint, Date>();
  const timeOf = async (b: bigint) => { if (!times.has(b)) times.set(b, new Date(Number((await client.getBlock({ blockNumber: b })).timestamp) * 1000)); return times.get(b)!; };
  const contracts = opts.feeContracts.map((c) => c.toLowerCase() as `0x${string}`);
  let events = 0;

  for (const [a, b] of chunkRanges(from, head, opts.chunkSize)) {
    const [transfers, collects] = await Promise.all([
      client.getLogs({ address: WETH_BASE as `0x${string}`, event: WETH_TRANSFER, args: { from: contracts, to: opts.treasury }, fromBlock: a, toBlock: b }),
      client.getLogs({ address: contracts, event: DOPPLER_COLLECT, fromBlock: a, toBlock: b }),
    ]);
    const rows: FeeEventRow[] = [];
    for (const l of transfers) {
      rows.push({ chainId: 8453, txHash: l.transactionHash.toLowerCase(), logIndex: l.logIndex, leg: 0, blockNumber: l.blockNumber, blockTime: await timeOf(l.blockNumber),
        tokenAddress: null, protocol: "doppler", source: "rehype_hook", role: "platform", slotIndex: null,
        recipient: opts.treasury.toLowerCase(), feeToken: WETH_BASE, amountRaw: l.args.value as bigint, decimals: 18 });
    }
    for (const l of collects) {
      const t = byPool.get(String(l.args.poolId).toLowerCase());
      if (!t) continue;
      rows.push(...dopplerCollectRows({ transactionHash: l.transactionHash, logIndex: l.logIndex, blockNumber: l.blockNumber, args: l.args as { poolId: string; fees0: bigint; fees1: bigint } }, t, await timeOf(l.blockNumber)));
    }
    if (rows.length) await store.insertFeeEvents(rows);
    events += rows.length;
    await store.setCursor(8453, "doppler", b);
  }
  return { from, head, events };
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/dopplerIndexer.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/dopplerIndexer.ts lib/fees/__tests__/dopplerIndexer.test.ts
git commit -m "feat(fees): legacy Doppler indexer (treasury hook fee = platform, Collect = gross)"
```

---

### Task 9: Reconciliation

**Files:**
- Create: `lib/fees/reconcile.ts`
- Test: `lib/fees/__tests__/reconcile.test.ts`

**Interfaces:**
- Consumes: `FeeStore.sumFlows`, `recordReconciliation`, `FEE_LOCKER_READ_ABI`, `IndexerClient`
- Produces:
```ts
export interface Mismatch { feeOwner: string; feeToken: string; expected: bigint; onchain: bigint }
export function findMismatches(totals: FlowTotal[], onchain: Map<string, bigint>): Mismatch[] // key `${owner}:${token}`
export class ReconciliationError extends Error { constructor(public chainId: number, public mismatches: Mismatch[]) }
export async function reconcileChain(client: IndexerClient, cfg: ClankerChainFeeConfig, store: FeeStore, head: bigint): Promise<{ checked: number }>
```

- [ ] **Step 1: Write the failing tests**

`lib/fees/__tests__/reconcile.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { findMismatches } from "../reconcile";

describe("findMismatches", () => {
  const totals = [
    { feeOwner: "0xa", feeToken: "0xw", deposited: BigInt(100), claimed: BigInt(60) },
    { feeOwner: "0xb", feeToken: "0xw", deposited: BigInt(10), claimed: BigInt(10) },
  ];
  it("passes when deposited − claimed equals availableFees", () => {
    expect(findMismatches(totals, new Map([["0xa:0xw", BigInt(40)], ["0xb:0xw", BigInt(0)]]))).toEqual([]);
  });
  it("reports each disagreeing pair (e.g. partial getLogs)", () => {
    expect(findMismatches(totals, new Map([["0xa:0xw", BigInt(41)], ["0xb:0xw", BigInt(0)]]))).toEqual([
      { feeOwner: "0xa", feeToken: "0xw", expected: BigInt(40), onchain: BigInt(41) },
    ]);
  });
  it("treats a missing onchain read as a mismatch, not a pass", () => {
    expect(findMismatches(totals.slice(0, 1), new Map())).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run lib/fees/__tests__/reconcile.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/reconcile.ts`:
```ts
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
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run lib/fees/__tests__/reconcile.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/reconcile.ts lib/fees/__tests__/reconcile.test.ts
git commit -m "feat(fees): fee-locker reconciliation that fails loudly"
```

---

### Task 10: Price pass, run orchestration, cron entry

**Files:**
- Create: `lib/fees/pricePass.ts`, `lib/fees/run.ts`, `scripts/index-fees.ts`, `railway.fee-index-cron.toml`
- Modify: `package.json` (add a script)
- Test: `lib/fees/__tests__/pricePass.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
```ts
export async function pricePass(store: FeeStore, fetchFn: FetchLike, opts?: { limit?: number; retryAfterMs?: number }): Promise<{ fetched: number; unpricedKeys: number; applied: number }>
export interface RunReport { ok: boolean; chains: Array<{ chainId: number; ok: boolean; error?: string; result?: unknown }>; doppler: { ok: boolean; error?: string; result?: unknown }; prices?: unknown; tokenCache?: number }
export async function runFeeIndex(deps?: { store?: FeeStore; clientFor?: (chainId: number) => IndexerClient; fetchFn?: FetchLike }): Promise<RunReport>
```

- [ ] **Step 1: Write the failing tests**

`lib/fees/__tests__/pricePass.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { pricePass } from "../pricePass";
import type { FeeStore } from "../store";

function store(keys: Array<{ chainId: number; token: string; day: string }>, cached: Record<string, { price: number | null; fetchedAt: Date }> = {}) {
  const upserts: unknown[] = [];
  const s = {
    listUnpricedKeys: async () => keys,
    getPrice: async (c: number, t: string, d: string) => cached[`${c}:${t}:${d}`],
    upsertPrice: async (...a: unknown[]) => { upserts.push(a); },
    applyPrices: async () => 7,
  } as unknown as FeeStore;
  return { s, upserts };
}

describe("pricePass", () => {
  it("fetches missing prices, records nulls, and applies", async () => {
    const { s, upserts } = store([{ chainId: 8453, token: "0xw", day: "2026-09-01" }, { chainId: 8453, token: "0xsmall", day: "2026-09-01" }]);
    const fetchFn = vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => ({ coins: url.includes("0xw") ? { "base:0xw": { price: 2000 } } : {} }) }));
    const r = await pricePass(s, fetchFn);
    expect(r).toEqual({ fetched: 2, unpricedKeys: 1, applied: 7 });
    expect(upserts).toEqual([[8453, "0xw", "2026-09-01", 2000, "defillama"], [8453, "0xsmall", "2026-09-01", null, "defillama"]]);
  });

  it("does not re-ask DefiLlama within the retry window for a known-null price", async () => {
    const { s } = store([{ chainId: 8453, token: "0xsmall", day: "2026-09-01" }], { "8453:0xsmall:2026-09-01": { price: null, fetchedAt: new Date() } });
    const fetchFn = vi.fn();
    const r = await pricePass(s, fetchFn as never);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(r.unpricedKeys).toBe(1);
  });

  it("leaves rows unpriced (no upsert) when DefiLlama errors, so they retry next run", async () => {
    const { s, upserts } = store([{ chainId: 8453, token: "0xw", day: "2026-09-01" }]);
    const fetchFn = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const r = await pricePass(s, fetchFn);
    expect(upserts).toEqual([]);
    expect(r.unpricedKeys).toBe(1);
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run lib/fees/__tests__/pricePass.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`lib/fees/pricePass.ts`:
```ts
import { LLAMA_CHAIN_KEY } from "./config";
import { fetchDailyPrice, type FetchLike } from "./pricing";
import type { FeeStore } from "./store";

export async function pricePass(store: FeeStore, fetchFn: FetchLike, opts: { limit?: number; retryAfterMs?: number } = {}) {
  const retryAfter = opts.retryAfterMs ?? 24 * 60 * 60 * 1000;
  const keys = await store.listUnpricedKeys(opts.limit ?? 500);
  let fetched = 0, unpricedKeys = 0;
  for (const k of keys) {
    const cached = await store.getPrice(k.chainId, k.token, k.day);
    if (cached?.price != null) continue;
    if (cached && Date.now() - cached.fetchedAt.getTime() < retryAfter) { unpricedKeys++; continue; }
    try {
      const price = await fetchDailyPrice(fetchFn, LLAMA_CHAIN_KEY[k.chainId], k.token, k.day);
      fetched++;
      await store.upsertPrice(k.chainId, k.token, k.day, price, "defillama");
      if (price == null) unpricedKeys++;
    } catch (err) {
      console.error(`[fees] price fetch failed ${k.chainId}:${k.token} ${k.day}:`, (err as Error).message);
      unpricedKeys++;
    }
  }
  return { fetched, unpricedKeys, applied: await store.applyPrices() };
}
```

`lib/fees/run.ts`:
```ts
import { createPublicClient } from "viem";
import { getChain } from "@/lib/chains/registry";
import { chainTransport } from "@/lib/launch/chainRpc";
import { getCollectEventContractCandidates } from "@/lib/doppler-fee-revenue";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { CLANKER_FEE_CHAINS, platformWallet } from "./config";
import { indexClankerChain, type IndexerClient } from "./clankerIndexer";
import { indexDoppler } from "./dopplerIndexer";
import { reconcileChain } from "./reconcile";
import { pricePass } from "./pricePass";
import type { FetchLike } from "./pricing";
import { createDbFeeStore, type FeeStore } from "./store";

export interface RunReport {
  ok: boolean;
  chains: Array<{ chainId: number; ok: boolean; error?: string; result?: unknown }>;
  doppler: { ok: boolean; error?: string; result?: unknown };
  prices?: unknown;
  tokenCache?: number;
}

const defaultClient = (chainId: number) =>
  createPublicClient({ chain: getChain(chainId).viemChain, transport: chainTransport(chainId) }) as unknown as IndexerClient;

export async function runFeeIndex(deps: { store?: FeeStore; clientFor?: (chainId: number) => IndexerClient; fetchFn?: FetchLike } = {}): Promise<RunReport> {
  const store = deps.store ?? createDbFeeStore();
  const clientFor = deps.clientFor ?? defaultClient;
  const platform = platformWallet();
  const report: RunReport = { ok: true, chains: [], doppler: { ok: true } };

  for (const cfg of CLANKER_FEE_CHAINS) {
    try {
      const client = clientFor(cfg.chainId);
      const result = await indexClankerChain(client, cfg, store, platform);
      const rec = await reconcileChain(client, cfg, store, result.head);
      report.chains.push({ chainId: cfg.chainId, ok: true, result: { ...result, reconciled: rec.checked } });
    } catch (err) {
      report.ok = false;
      report.chains.push({ chainId: cfg.chainId, ok: false, error: (err as Error).message });
    }
  }
  try {
    const feeContracts = Array.from(new Set([...getCollectEventContractCandidates(), DOPPLER_CONTRACTS.RehypeDopplerHookInitializer].map((a) => String(a).toLowerCase())));
    report.doppler.result = await indexDoppler(clientFor(8453), store, { treasury: platform, feeContracts, chunkSize: BigInt(9000), confirmations: BigInt(30) });
  } catch (err) {
    report.ok = false;
    report.doppler = { ok: false, error: (err as Error).message };
  }
  report.prices = await pricePass(store, deps.fetchFn ?? ((url) => fetch(url)));
  report.tokenCache = await store.refreshTokenFeeCache();
  return report;
}
```

`scripts/index-fees.ts`:
```ts
import * as dotenv from "dotenv";
import { runFeeIndex } from "../lib/fees/run";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// Cron + backfill are the same command: the first run starts from each chain's startBlock.
async function main() {
  const start = Date.now();
  const report = await runFeeIndex();
  console.log(`[fees] done in ${Date.now() - start}ms ${JSON.stringify(report, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
  if (!report.ok) process.exit(1);
}

main().catch((err) => {
  console.error(`[fees] fatal: ${(err as Error).message}`);
  process.exit(1);
});
```

`railway.fee-index-cron.toml`:
```toml
# Fee-event indexer (lib/fees). Schedule in Railway UI: "15 * * * *" (hourly).
# Exits non-zero on reconciliation mismatch or attribution error so Railway shows the failure.
[build]
builder = "NIXPACKS"
buildCommand = "npm install --include=dev --legacy-peer-deps"

[deploy]
startCommand = "npm run cron:index-fees"
restartPolicyType = "NEVER"
```

`package.json` scripts: add `"cron:index-fees": "npx tsx scripts/index-fees.ts"`.

- [ ] **Step 4: Run all fee tests, the typecheck and the lint**

Run: `npx vitest run lib/fees && npx tsc --noEmit && npm run lint`
Expected: all fee tests pass; no new type or lint errors.

- [ ] **Step 5: Commit**
```bash
git add lib/fees/pricePass.ts lib/fees/run.ts lib/fees/__tests__/pricePass.test.ts scripts/index-fees.ts railway.fee-index-cron.toml package.json
git commit -m "feat(fees): price pass, run orchestration, hourly Railway cron entry"
```

---

### Task 11: Shadow comparison against audit golden values

**Files:**
- Create: `scripts/compare-fee-index.ts`

**Interfaces:**
- Consumes: the tables and views from Task 1 (populated in Task 12).
- Produces: a console table plus an exit code: 0 if every check passes, 1 otherwise.

- [ ] **Step 1: Write the script**

`scripts/compare-fee-index.ts`:
```ts
import * as dotenv from "dotenv";
import { neon } from "@neondatabase/serverless";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// Golden values from the read-only onchain audits of 2026-09-30.
async function main() {
  const q = neon(process.env.DATABASE_URL!);
  const checks: Array<{ name: string; got: string; want: string; ok: boolean }> = [];
  const add = (name: string, got: number, want: number, tol: number) =>
    checks.push({ name, got: got.toFixed(6), want: `${want} ±${tol}`, ok: Math.abs(got - want) <= tol });

  const [mini] = await q`SELECT COALESCE(SUM(amount_raw) / 1e18, 0)::float AS weth FROM fee_events
    WHERE role = 'mini_owner' AND fee_token = '0x4200000000000000000000000000000000000006' AND chain_id = 8453 AND block_number <= 51990000`;
  add("MINI-pool WETH fees to block 51.99M", Number(mini.weth), 31.117, 0.01);

  const [swat] = await q`SELECT COUNT(DISTINCT (tx_hash, log_index))::int AS n FROM fee_events e JOIN deployed_tokens d ON lower(d.token_address) = e.token_address
    WHERE d.symbol = 'SWAT' AND e.source = 'doppler_collect'`;
  add("SWAT Collect events (DB had 11)", Number(swat.n), 10, 0);

  const [build] = await q`SELECT
      (SELECT COALESCE(SUM(amount_raw) FILTER (WHERE leg = 0), 0)::text FROM fee_events e WHERE e.token_address = lower(d.token_address) AND e.source = 'doppler_collect') AS f0,
      d.doppler_collected_fees0_raw AS old0
    FROM deployed_tokens d WHERE d.symbol = 'BUILD' LIMIT 1`;
  add("BUILD fees0 raw matches old (correct) raw total", Number(build.f0 === build.old0), 1, 0);

  const [rehype] = await q`SELECT COALESCE(SUM(amount_raw) / 1e18, 0)::float AS weth FROM fee_events WHERE source = 'rehype_hook' AND block_time < '2026-09-30'`;
  add("Doppler treasury hook fee WETH (audit ≈4.10)", Number(rehype.weth), 4.10, 0.05);

  const [recon] = await q`SELECT COUNT(*) FILTER (WHERE NOT ok)::int AS bad, COUNT(*)::int AS n FROM fee_reconciliation_runs
    WHERE run_at = (SELECT MAX(run_at) FROM fee_reconciliation_runs)`;
  add("latest reconciliation mismatches", Number(recon.bad), 0, 0);

  const [slots] = await q`SELECT COUNT(*)::int AS n FROM fee_events WHERE protocol = 'clanker' AND role NOT IN ('platform','creator','mini_buyback','referrer','mini_owner')`;
  add("clanker rows with unexpected role", Number(slots.n), 0, 0);

  const [plat] = await q`SELECT COALESCE(SUM(usd), 0)::float AS usd, COALESCE(SUM(unpriced), 0)::int AS unpriced FROM v_platform_revenue_daily`;
  console.log(`Platform revenue (all-time, earn-time USD): $${Number(plat.usd).toFixed(2)} (${plat.unpriced} unpriced events)`);

  console.table(checks);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**
```bash
git add scripts/compare-fee-index.ts
git commit -m "feat(fees): shadow comparison script with audit golden values"
```

---

### Task 12: GATE: apply migration, backfill, shadow-verify (production, needs Jenil's go-ahead)

**Do not start this task without Jenil's explicit "go" in the conversation.** It writes to the production database (new tables only) and creates a Railway service.

- [ ] **Step 1: Get env from Railway into a local, gitignored file**

Run: `railway variables --project fd2c903a-1e2d-4707-a30f-7f817d2b6caf --environment production --service tokens.fun --kv > .env.local`
Then run `git check-ignore .env.local`. Expected: `.env.local` is printed (it's ignored). Never print or commit this file.

- [ ] **Step 2: Apply the migration**

Run: `node scripts/run-migration-0022.mjs`
Expected: `Verified 13/13 relations`.

- [ ] **Step 3: Backfill (the first run is the backfill)**

Run: `npm run cron:index-fees 2>&1 | tee /tmp/fee-backfill.log`
Expected: exit 0, and each chain shows `ok: true` with `reconciled > 0`.
- On `ReconciliationError` for Arbitrum: set its `startBlock` to `BigInt(356369358)`, commit, delete that chain's cursors (`DELETE FROM fee_index_cursor WHERE chain_id = 42161`), and re-run.
- On any other mismatch: **stop** and report the mismatch lines to Jenil. Do not patch numbers.

- [ ] **Step 4: Compare**

Run: `npx tsx scripts/compare-fee-index.ts`
Expected: every check `ok: true`. Report the printed platform-revenue figure and the unpriced count to Jenil.

- [ ] **Step 5: Create the cron service**

In the Railway Minidev project:
- Duplicate the `revenue-cron-tokens` service settings into a new service `fee-index-cron`, with the same repo and branch `fix/fee-tracking` for now. Set its config path to `railway.fee-index-cron.toml` and its schedule to `15 * * * *`.
- The service needs `DATABASE_URL`, `ADMIN_WALLET_ADDRESS`, `BASE_RPC_URL`, `ROBINHOOD_RPC_URL`, `ARBITRUM_RPC_URL`. Reference them from `tokens.fun`.

Expected: the next scheduled run exits 0, and `fee_reconciliation_runs` gains rows with `ok = true`.

- [ ] **Step 6: Push the branch**
```bash
git push -u origin fix/fee-tracking
```

---

### Task 13: tokens.fun read-path cutover

**Files:**
- Create: `lib/fees/read.ts`, `lib/fees/__tests__/read.test.ts`, `db/migrations/0023_mini_protocol.sql`, `scripts/run-migration-0023.mjs`
- Modify:
  - `app/page.tsx:28-47,97,167,260,495`
  - `lib/server/token-read-model.ts:29-66`
  - `app/api/our-tokens/route.ts:37,66-68`
  - `lib/server/leaderboard-read-model.ts:34,173`
  - `app/api/referral/earnings/route.ts:18-45`
  - `app/api/revenue/route.ts`
  - `lib/revenue-refresh.ts`
  - `app/api/cron/refresh-market-data/route.ts:30`
  - `app/coin/[id]/page.tsx:192`, `app/app/[appId]/page.tsx:203`, `app/profile/[walletAddress]/page.tsx:172`, `components/coin/DashboardPanel.tsx:116`
- Delete: `lib/clanker-fee-revenue.ts`, `lib/revenue-ledger.ts` writers (keep the file only if the dashboard still imports it; it doesn't)

**Interfaces:**
- Consumes: the views from Task 1, populated by Task 12.
- Produces:
```ts
export interface UsdTotal { usd: number; unpriced: number }
export function parseUsdTotal(row: { usd?: unknown; unpriced?: unknown } | undefined): UsdTotal
export async function getPlatformRevenue(since?: Date): Promise<UsdTotal>
export async function getReferrerEarnings(recipient: string): Promise<Map<string, UsdTotal>> // token → earnings
```

- [ ] **Step 1: Write the failing test**

`lib/fees/__tests__/read.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { parseUsdTotal } from "../read";

describe("parseUsdTotal", () => {
  it("parses numeric strings from Postgres", () => {
    expect(parseUsdTotal({ usd: "197.4", unpriced: "3" })).toEqual({ usd: 197.4, unpriced: 3 });
  });
  it("returns zeros for an empty result, never NaN", () => {
    expect(parseUsdTotal(undefined)).toEqual({ usd: 0, unpriced: 0 });
    expect(parseUsdTotal({ usd: null, unpriced: null })).toEqual({ usd: 0, unpriced: 0 });
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run lib/fees/__tests__/read.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `lib/fees/read.ts`**
```ts
import { sql } from "drizzle-orm";
import { db } from "@/db";

export interface UsdTotal { usd: number; unpriced: number }
type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => ((r as { rows?: Row[] }).rows ?? (r as Row[]));

export function parseUsdTotal(row: { usd?: unknown; unpriced?: unknown } | undefined): UsdTotal {
  const usd = Number(row?.usd ?? 0);
  const unpriced = Number(row?.unpriced ?? 0);
  return { usd: Number.isFinite(usd) ? usd : 0, unpriced: Number.isFinite(unpriced) ? unpriced : 0 };
}

/** Platform revenue = Clanker Platform slot + legacy Doppler treasury hook fee, USD at earn time. */
export async function getPlatformRevenue(since?: Date): Promise<UsdTotal> {
  const r = rows(await db.execute(since
    ? sql`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_platform_revenue_daily WHERE day >= ${since.toISOString().slice(0, 10)}`
    : sql`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_platform_revenue_daily`));
  return parseUsdTotal(r[0]);
}

export async function getReferrerEarnings(recipient: string): Promise<Map<string, UsdTotal>> {
  const r = rows(await db.execute(sql`SELECT token_address, usd, unpriced FROM v_referrer_earnings_by_token WHERE recipient = ${recipient.toLowerCase()}`));
  return new Map(r.map((x) => [String(x.token_address), parseUsdTotal(x)]));
}
```

- [ ] **Step 4: Swap the call sites** (each is a mechanical change; follow exactly)

1. **`app/page.tsx:28-47`:** replace the body of `getPlatformRevenueUsd()` with:
   ```ts
   try { return (await getPlatformRevenue()).usd; }
   catch (err) { console.error("[Home] Failed to read platform revenue:", err); return 0; }
   ```
   - Update its comment to: "Platform revenue = Clanker Platform-slot share (+ legacy Doppler treasury hook fee), USD at earn time, from fee_events."
   - Import `getPlatformRevenue` from `@/lib/fees/read`, and remove the `sumLedgerRevenueUsd` import.
2. **`dopplerCollectedRevenueUsd` → `feesGeneratedUsd`** at `app/page.tsx:97,167,260,495`, `app/api/our-tokens/route.ts:37,66`, `lib/server/leaderboard-read-model.ts:34,173`, and `lib/server/token-read-model.ts:30` (`getCachedRevenueUsd`). This per-token figure now means *gross fees generated*.
3. **`lib/server/token-read-model.ts:50-66`:** the MINI branch becomes `const p = (await getPlatformRevenue()).usd; return p > 0 ? p : cached;`. Remove the ledger and live-sum fallback.
4. **`app/api/referral/earnings/route.ts:18-45`:** keep selecting the referred tokens, but drop `dopplerCollectedRevenueUsd`.
   - Compute `const earned = await getReferrerEarnings(walletAddress);`.
   - For each token: `referralEarning = earned.get(token.tokenAddress.toLowerCase())?.usd ?? 0` and `revenue = Number(token.feesGeneratedUsd || 0)`. Select `feesGeneratedUsd: deployedTokens.feesGeneratedUsd`.
   - Delete the `* 0.10` constant. It was wrong for Clanker, where the referrer gets 5% of the post-protocol pool.
5. **`app/api/revenue/route.ts`:** make it read-only. Return `{ platform: await getPlatformRevenue() }` and remove the `getRevenueSnapshot` call that rescans and overwrites. `components/admin/AdminPageClient.tsx:222` and `hooks/useDopplerAdmin.ts:266` read this response. Update them to show `platform.usd` and `platform.unpriced` (read each file around those lines; the change is a field rename).
6. **`lib/revenue-refresh.ts`:** make `refreshRevenue()` return `{ disabled: "replaced by lib/fees (cron:index-fees)" }` without calling the Doppler or Clanker writers. Delete `lib/clanker-fee-revenue.ts`. Leave `lib/doppler-fee-revenue.ts` in place (its exports are used by `lib/fees/run.ts` and the admin tools), but delete `refreshDopplerFeeRevenue` and `refreshSingleDopplerFeeRevenue` and their now-unused helpers. Run `npx tsc --noEmit` to find leftovers.
7. **`app/api/cron/refresh-market-data/route.ts:30`:** replace `sumLedgerRevenueUsd()` with `(await getPlatformRevenue()).usd`.
8. **Labels:** at `app/coin/[id]/page.tsx:192`, `app/app/[appId]/page.tsx:203` and `app/profile/[walletAddress]/page.tsx:172`, set the `label` of the `id: "revenue"` stat to `"Fees"` (matching `app/agent/[id]/page.tsx:367`). Change `components/coin/DashboardPanel.tsx:116` `Revenue` → `Fees`. MINI's card keeps the label `"Platform revenue"`; set it where `applyMiniOverride` is used in `app/page.tsx:378-386` if the card label is passed there, and otherwise leave it.
9. **Add `db/migrations/0023_mini_protocol.sql`:**
   ```sql
   -- MINI is a Clanker token (fee-tracking audit 2026-09-30). Safe only after lib/clanker-fee-revenue.ts is removed.
   UPDATE deployed_tokens SET protocol = 'clanker' WHERE lower(token_address) = '0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07';
   UPDATE token_revenue_ledger SET excluded = true WHERE doppler_revenue_usd < 1;
   ```
   Add `scripts/run-migration-0023.mjs` using the same pattern as 0022, verifying with `SELECT protocol FROM deployed_tokens WHERE lower(token_address) = '0x534b…0b07'` = `clanker`. Run it in production only after this task deploys.

- [ ] **Step 5: Verify**

Run: `npx vitest run && npx tsc --noEmit && npm run lint && npm run build`
Expected: all pass. Then `git grep -n "dopplerCollectedRevenueUsd\|sumLedgerRevenueUsd\|refreshClankerFeeRevenue" -- app lib components hooks`. Expected: only `db/schema.ts` and `lib/doppler-fee-revenue.ts` internals remain.

- [ ] **Step 6: Commit**
```bash
git add -A lib/fees app lib components hooks db/migrations/0023_mini_protocol.sql scripts/run-migration-0023.mjs
git commit -m "feat(fees): tokens.fun reads platform revenue/fees from fee_events; remove revalue+ledger writers"
```

---

### Task 14: Dashboard cutover

**Worktree:** `git -C /Users/jenil/Desktop/Code/Tokens/tokens.fun-dashboard worktree add -b fix/fee-tracking ../tokens.fun-dashboard-fee-fix origin/main`, then work in `…/tokens.fun-dashboard-fee-fix`.

**Files:**
- Create: `lib/queries/fee-events.ts`
- Modify: `lib/queries/mini-fees.ts` (rewrite `getMiniFees`), `lib/queries/market.ts:5,226,248,315-323,368-378,405-489`, `app/page.tsx:152-160,215-296`, `db/schema.ts:79` (add `feesGeneratedUsd`)

**Interfaces:**
- Produces:
```ts
export interface UsdTotal { usd: number; unpriced: number }
export async function getPlatformRevenueUsd(since: Date | null): Promise<UsdTotal>
export async function getGrossFeesUsd(since: Date | null): Promise<UsdTotal>
export async function getCreatorEarningsUsd(since: Date | null): Promise<UsdTotal>
export async function getMiniFeeTotals(): Promise<{ usd: number; wethFees: number; miniFees: number; deposits: number; unpriced: number }>
```

- [ ] **Step 1: Write `lib/queries/fee-events.ts`**
```ts
import { neon } from '@neondatabase/serverless';

const q = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
export interface UsdTotal { usd: number; unpriced: number }
const MINI = '0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07';
const WETH = '0x4200000000000000000000000000000000000006';
const toTotal = (r?: Record<string, unknown>): UsdTotal => ({ usd: Number(r?.usd ?? 0) || 0, unpriced: Number(r?.unpriced ?? 0) || 0 });
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '1970-01-01');

// All figures: USD fixed at the day each fee was earned (fee_events, tokens.fun lib/fees).
export async function getPlatformRevenueUsd(since: Date | null): Promise<UsdTotal> {
  if (!q) return { usd: 0, unpriced: 0 };
  const [r] = await q`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_platform_revenue_daily WHERE day >= ${day(since)}`;
  return toTotal(r);
}
export async function getGrossFeesUsd(since: Date | null): Promise<UsdTotal> {
  if (!q) return { usd: 0, unpriced: 0 };
  const [r] = await q`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_gross_fees_daily WHERE day >= ${day(since)}`;
  return toTotal(r);
}
export async function getCreatorEarningsUsd(since: Date | null): Promise<UsdTotal> {
  if (!q) return { usd: 0, unpriced: 0 };
  const [r] = await q`SELECT SUM(usd) AS usd, SUM(unpriced) AS unpriced FROM v_creator_earnings_daily WHERE day >= ${day(since)}`;
  return toTotal(r);
}
export async function getMiniFeeTotals() {
  if (!q) return { usd: 0, wethFees: 0, miniFees: 0, deposits: 0, unpriced: 0 };
  const [r] = await q`SELECT COALESCE(SUM(usd), 0) AS usd,
      COALESCE(SUM(amount_raw / power(10::numeric, decimals)) FILTER (WHERE fee_token = ${WETH}), 0) AS weth,
      COALESCE(SUM(amount_raw / power(10::numeric, decimals)) FILTER (WHERE fee_token = ${MINI}), 0) AS mini,
      COALESCE(SUM(deposits), 0) AS deposits, COALESCE(SUM(unpriced), 0) AS unpriced
    FROM v_mini_fees_daily`;
  return { usd: Number(r.usd), wethFees: Number(r.weth), miniFees: Number(r.mini), deposits: Number(r.deposits), unpriced: Number(r.unpriced) };
}
```

- [ ] **Step 2: Rewrite `getMiniFees()` in `lib/queries/mini-fees.ts`**

Keep the exported `MiniFeesStats` type and `MINI_TOKEN_ADDRESS`. Replace the body of `getMiniFees` (from line 264 to the end of the function) with:
```ts
export async function getMiniFees(): Promise<MiniFeesStats> {
  const t = await getMiniFeeTotals();
  return {
    live: t.deposits > 0,
    totalFeesUsd: t.usd,           // USD at earn time — not revalued at today's ETH price
    wethFees: t.wethFees,
    miniFees: t.miniFees,
    ethPriceUsd: 0,                // no longer used for valuation
    miniPriceUsd: 0,
    depositCount: t.deposits,
    recipients: [],
  };
}
```
Then delete the now-unused Clanker-API recipient lookup, the hardcoded checkpoint constants (lines 37-42), the checkpoint read/write helpers and the RPC scan. `npm run build` will flag any leftovers. `scripts/backfill-mini-history.mjs` stays untouched, but add a first-line comment: `// SUPERSEDED by fee_events (tokens.fun lib/fees); do not run.`

- [ ] **Step 3: Update `lib/queries/market.ts`**
- **Line 226** (`revenueUsd: deployedTokens.dopplerCollectedRevenueUsd`) → `revenueUsd: deployedTokens.feesGeneratedUsd`. Add `feesGeneratedUsd: text('fees_generated_usd'),` after line 79 in `db/schema.ts`.
- **Line 248** (`totalRevenue` aggregate): delete this aggregate field.
- **Lines 315-323:** keep `getMiniFees()` in the `Promise.all`, and set `const miniRevenue = miniFees?.live ? miniFees.totalFeesUsd : 0;` (unchanged).
- **Lines 368-378** (ledger block): replace with
  ```ts
  const [platform, gross, creator] = await Promise.all([
    getPlatformRevenueUsd(since ?? null), getGrossFeesUsd(since ?? null), getCreatorEarningsUsd(since ?? null),
  ]);
  const launchedTokenRevenue = platform.usd;
  ```
- **Snapshot `cur`:** set `launched_fees_usd: gross.usd` and keep `mini_fees_usd: miniRevenue`. Snapshots are now earned-time cumulative, so windowed differences are meaningful.
- **Delete the whole `platformRevenue` block (lines ~431-458)** (treasury inflows) and the `launchedFeesWindow` differencing. Return:
  ```ts
  totalRevenue: platform.usd,            // platform revenue only; MINI fees are NOT revenue
  launchedTokenRevenue: platform.usd,
  launchedFeesWindow: gross.usd,
  platformRevenue: platform.usd,
  creatorEarnings: creator.usd,
  unpricedEvents: platform.unpriced + gross.unpriced,
  ```

- [ ] **Step 4: Update the cards in `app/page.tsx:215-296`**
- Add `creatorEarnings: number; unpricedEvents: number;` to `MarketData`.
- Delete the `CREATOR_PCT` / `DOPPLER_PCT` constants and the derived cuts (lines ~222-227). They were Doppler-era guesses.
- The four KPI cards become:
  - `label="Gross LP Fees"`, value `launchedTokenFees`, sub `"All slots, USD when earned"`
  - `label="Creator Earnings"`, value `m?.creatorEarnings`
  - `label="Platform Revenue"`, value `platformRevenue`, sub `"Clanker platform share + legacy Doppler fee"`
  - `label="Unpriced events"`, value `String(m?.unpricedEvents ?? 0)`, sub `"Excluded from USD totals"`
- In the MINI section, label the fees KPI `"MINI Fees (not revenue)"`.

- [ ] **Step 5: Verify**

Run: `npm run lint && npm run build`
Expected: both pass. Then run `npm run dev` against the production DB (read-only views) and check:
- "Platform Revenue" (all) matches the platform figure printed by `compare-fee-index.ts` in Task 12.
- MINI fees is about 31.12 WETH worth, in USD at earn time.

- [ ] **Step 6: Commit and push**
```bash
git add -A lib/queries app/page.tsx db/schema.ts scripts/backfill-mini-history.mjs
git commit -m "feat(fees): dashboard reads fee_events views; remove treasury-inflow revenue and hardcoded MINI checkpoint"
git push -u origin fix/fee-tracking
```

---

### Task 15: Ship

- [ ] **Step 1:** Open two PRs (tokens.fun `fix/fee-tracking`, dashboard `fix/fee-tracking`). Each body links both specs and pastes the Task 12 comparison table.
- [ ] **Step 2:** After merge and deploy:
  - Run `node scripts/run-migration-0023.mjs` in production.
  - Point the `fee-index-cron` service at `main`.
  - Remove or disable the `revenue-cron-tokens` Railway service. Its `refreshRevenue()` is now a no-op.
- [ ] **Step 3: Follow-up after one clean week** (a new ticket, not this plan): drop `token_revenue_ledger`, `revenue_scan_state`, the `deployed_tokens.doppler_collected_revenue_usd` / `lifetime_fees_*` columns and `platform_swap_fees_weth`. That needs its own migration and approval.
