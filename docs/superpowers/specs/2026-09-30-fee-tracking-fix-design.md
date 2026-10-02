# Fee & revenue tracking fix: tokens.fun + tokens.fun-dashboard

Date: 2026-09-30 · Status: draft for review · Scope: `tokens.fun` (origin/main) and `tokens.fun-dashboard`

## 1. Why

A read-only onchain audit on 2026-09-30 found that the fee and revenue numbers in both apps can't
be trusted. The raw onchain reads are right. Everything built on top of them is wrong.

| Figure | Shown | Reality | Cause |
|---|---|---|---|
| MINI all-time fees (dashboard) | 15.545 WETH | ≈31.12 WETH | Recipient comes from the Clanker API (stale since 2025-11-26, when it changed onchain to `0x7c04…7090`), so the scan stopped at the old wallet |
| "Platform revenue" (tokens.fun home) | $1,928 | Doppler platform share is $0 | 100% of Doppler LP fees shown as revenue (85% creator / 10% buyback / 5% Doppler). Buyback is **not** revenue. |
| Clanker revenue (all 50 tokens, since the 2026-07-22 switch) | $0 | Non-zero (e.g. 0.42 WETH reached treasury Jul 22–Sep 19 from the FeeLocker) | `lifetime_fees_weth` is only credited by the cron's own harvest, which rarely realizes anything. It would also be gross, not the platform share. |
| Dashboard "Platform Revenue" card | 10.197 WETH inflow | Includes 0.80 WETH of personal transfers and likely MINI fees | Counts every WETH transfer into treasury `0xc8A8…7D57` |

**Other confirmed defects:**
- USD is revalued at *today's* price on every run, so cumulative totals go down on some days.
- `/api/revenue` rescans and overwrites raw totals without advancing the global cursor, which
  double counts (SWAT has 11 collects in the DB vs 10 onchain).
- Unpriced token sides are silently counted as $0.
- Checkpoint write errors are swallowed; the MINI scan has been stuck since 2026-09-09.
- MINI's row says `protocol='doppler'`.
- A deleted test token is still in the ledger.

## 2. Definitions (the contract both apps implement)

**Tokens revenue = the platform's own share, valued at the time it was earned.**

**Clanker (every launch since 2026-07-22) — Platform slot:**
- Clanker takes 20% of LP fees.
- The remaining 80% is split by reward slot (`lib/launch/clankerRewards.ts`):
  - no referral: Platform 50% / Creator 40% / MINI buyback 10%
  - with referral: Platform 45% / Creator 40% / MINI buyback 10% / Referrer 5%
- Revenue is fees attributed to the **Platform slot (index 0)** of each non-MINI Clanker token.
- Covers Base, Robinhood Chain and Arbitrum.

**Doppler (legacy, before 2026-07-22) — Rehype hook swap fee only:**
- The Rehype hook swap fee paid to treasury counts as revenue.
- Doppler LP fees are never revenue.

**Never revenue:**
- The MINI-buyback slot and Doppler buyback wallet `0x6DCe`.
- Creator and referrer slots.
- Clanker and Doppler protocol cuts.
- MINI's own pool fees. These are a separate, labelled stream.
- Plain transfers into treasury.

**Also shown, clearly labelled as not revenue:**
- Gross LP fees
- Creator earnings
- Referral payouts
- Buyback funding
- MINI fees

## 3. Design

### 3.1 One append-only fee-event ledger (single writer)

A new table in the shared DB, written **only** by one indexer in tokens.fun and read by both apps:

```
fee_events
  chain_id, tx_hash, log_index          -- PRIMARY KEY: a rescan can never double count
  block_number, block_time
  token_address                         -- the pool's token the fee came from
  protocol        'clanker' | 'doppler'
  source          'clanker_feelocker' | 'doppler_collect' | 'rehype_hook'
  role            'platform' | 'creator' | 'mini_buyback' | 'referrer' | 'protocol' | 'gross' | 'mini_owner'
  recipient       address
  fee_token, amount_raw (numeric), decimals
  price_usd       -- fee_token price on block_time's day; NULL = unpriced
  usd_at_earn     -- amount × price_usd, fixed at insert, never updated
fee_index_cursor (chain_id, source) → last_block      -- advanced in the same tx as the inserts
```

**Attribution rules:**
- **Clanker.** A FeeLocker `StoreTokens` deposit is attributed to a token through the LP-locker
  event (`ClaimedRewards` / `FeesSwapped`) in the same tx.
- **Clanker role.** The role comes from the token's reward-slot index via `tokenRewards(token)`,
  never from the recipient address. This stays correct even if Platform and MINI-buyback share a
  wallet. The implementation plan must first verify, on a real multi-slot tx, how deposits map to
  slots.
- **Doppler.** `Collect` events are stored with `role='gross'`, and the known shares are derived
  as view rows. Rehype hook transfers into treasury are stored with `role='platform'`.
- **MINI.** The recipient is read onchain from `tokenRewards(MINI)` on legacy locker
  `0x63D2…3496`, replaying `RewardRecipientUpdated`. Only deposits from the MINI pool are
  counted, with `role='mini_owner'`.

**Scanning:**
- Chunks of ≤10k blocks (a large-range `getLogs` was seen returning partial results silently).
- 50-block reorg overlap.
- Upserts are `ON CONFLICT DO NOTHING`.

**Pricing:**
- DefiLlama historical daily price for WETH and paired tokens; pool TWAP/spot at the block as a
  fallback for small tokens.
- If no price is available, `price_usd` stays NULL. The event is excluded from USD totals, and
  totals display an "n unpriced" note. **It is never counted as $0.**

### 3.2 Reconciliation (fails loudly)

After each run, for every tracked recipient and fee token:

  Σ deposits − Σ claims == `FeeLocker.availableFees(owner, token)`

- A mismatch marks the run failed and logs a structured error. The existing alert path is used if
  one exists; otherwise the error is surfaced on the dashboard's reliability view.
- No more swallowed `catch {}` around writes.

### 3.3 Reads

Both apps read revenue only from views over `fee_events`:
- `v_platform_revenue_daily`: sum of `usd_at_earn` by day × product (clanker, doppler_legacy) ×
  chain, `role='platform'`, MINI excluded.
- `v_mini_fees_daily`
- `v_gross_fees_daily`
- `v_creator_earnings_daily`

**tokens.fun**
- The home "Platform revenue" and token cards read the views.
- `lib/revenue-ledger.ts`, the revalue-at-current-price paths in `doppler-fee-revenue.ts`, and
  `clanker-fee-revenue.ts` are removed.
- `/api/revenue` becomes read-only. It no longer rescans or writes.

**dashboard**
- `mini-fees.ts` reads `v_mini_fees_daily`. The Clanker-API recipient lookup and the hardcoded
  checkpoint are deleted.
- `market.ts` `totalRevenue` = platform revenue only. MINI fees are shown as their own labelled
  figure, not added into revenue.
- The "Platform Revenue" (treasury inflow) card is replaced by the platform-revenue view. The
  "Total Fees" card is relabelled "Gross LP fees".
- Daily snapshots store earned-in-period USD, not a revalued cumulative total.

**Data fixes**
- MINI row → `protocol='clanker'`.
- Mark the deleted test token `excluded`.

### 3.4 Backfill and rollout

1. **Additive migration:** `fee_events`, cursor table, views. No destructive changes.
2. **Backfill script,** run locally once, chunked, resumable:
   - Clanker from the migration block (2026-07-22) on all three chains.
   - Doppler and Rehype from the first launch.
   - MINI from its launch.
3. **Shadow mode.** The indexer runs on cron while the UIs still show old numbers. A comparison
   report checks it against the audit's golden values:
   - BUILD raw fees exact
   - SWAT 10 collects (not 11)
   - MINI ≈31.12 WETH to block ~51.99M
   - reconciliation passes for `0x7495`, `0x99be` and `0x7c04`
4. **Cut the UIs over** to the views (one PR per repo).
5. After one clean week, drop the dead columns and ledger table in a follow-up migration.

## 4. Testing

**Unit tests**
- Event decoding and slot attribution (fixtures from real txs, including a with-referral launch).
- Dedupe on rescan.
- Reorg overlap.
- Chunk boundary.
- Unpriced handling.
- Reconciliation math.

**Golden tests**
- The audit's per-token numbers and the MINI recipient-change history.

**Integration**
- The indexer against a recorded RPC fixture.
- The views return the expected daily sums.

**Regression**
- The home page and dashboard render with 0 events, only-unpriced events, and full data.

## 5. Out of scope

- UI redesign beyond relabelling and swapping data sources.
- Claiming or harvesting fees (collection crons are unchanged, except that they stop writing
  revenue).
- jenil.ai. Its EA computes the same definitions independently and cross-checks against these
  views.

## 6. Open items to verify at plan time

- The Platform and MINI-buyback wallet addresses (set in env, not code). Attribution is by slot
  either way.
- The exact Clanker v4 event that ties a FeeLocker deposit to a token and slot on each chain's
  locker version (Base post-4.2.19 locker, and Robinhood legacy vs current locker).
- Whether a free historical price source covers the long-tail Robinhood/Arbitrum paired tokens
  (USDG, NVDAc).
