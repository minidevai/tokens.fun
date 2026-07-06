# MINI Buyback — LP Fee Collection & Sweep

How every launched token funds the MINI buyback, and how to operate it.
**Scheduling is done from Railway cron, not Vercel cron.**

## Flow

```
Token launch ──► 10% of LP fees set as an on-chain beneficiary = BUYBACK_WALLET (0x6DCe)
                 (creator 85% − creatorBuyback / MINI 10% / Doppler 5%; immutable per pool)
                        │
  collect-fees ─────────┤ collectFees() distributes each token's 10% (TOKEN + WETH) → 0x6DCe
                        │
  sweep ────────────────┤ swap every accumulated token → WETH (Uniswap V4)
                        │ keep native ETH ≥ $0.50 (auto-unwrap WETH for gas)
                        │ forward ALL WETH → MINI_BUYBACK_DESTINATION (earnkit buyback wallet)
                        ▼
  earnkit ──────────────► swaps the WETH in its buyback wallet → MINI → burns
                           (configured in earnkit; not changed by this repo)
```

This 10% stream isn't split among recipients, so it goes **straight to the
earnkit buyback (Turnkey) wallet** — no 0xSplits round-trip. The x402 revenue
split (80/10/10) still uses its own Splits contract, unchanged.

Two distinct wallets, both must be the **same** `0x6DCe`:
- `NEXT_PUBLIC_BUYBACK_WALLET` — the on-chain beneficiary set at deploy.
- `BUYBACK_WALLET_ADDRESS` / `BUYBACK_WALLET_PRIVATE_KEY` — the signer the sweep uses.

## Code

| Piece | File |
|---|---|
| 10% MINI beneficiary at launch | `app/api/v1/deploy/route.ts`, `hooks/useTokenDeployment.ts` |
| Collect (rehype-aware, pre-filtered, bounded) | `app/api/cron/collect-fees/route.ts` |
| Sweep (token→WETH→buyback wallet, gas floor) | `lib/services/feeSweepService.ts` |
| Sweep endpoint (full reconcile) | `app/api/cron/sweep-fees/route.ts` |
| Manual collect (no DB) | `scripts/collect-token-fees-direct.ts` |
| Manual sweep | `scripts/sweep-fees-now.ts` |

`collect-fees` calls the sweep at the end (restricted to tokens just collected); `sweep-fees` is a standalone full reconcile.

## Environment

```
NEXT_PUBLIC_BUYBACK_WALLET   = 0x6DCe…           # on-chain beneficiary
BUYBACK_WALLET_ADDRESS       = 0x6DCe…           # MUST equal the above
BUYBACK_WALLET_PRIVATE_KEY   = …                 # signer for swaps/forward
MINI_BUYBACK_DESTINATION     = 0x…               # REQUIRED — earnkit buyback wallet; sweep no-ops until set
MINI_BUYBACK_PERCENT         = 10                # LP-fee share (also NEXT_PUBLIC_*)
NEXT_PUBLIC_MINI_BUYBACK_PERCENT = 10
CRON_SECRET                  = …                 # required to call the cron endpoints
TOKENS_GAS_WALLET_PRIVATE_KEY= …                 # pays gas for collectFees txs
# Optional tuning (defaults shown):
FEE_SWEEP_MIN_GAS_USD=2  FEE_SWEEP_GAS_TOPUP_USD=5  FEE_SWEEP_MIN_TOKEN_USD=1
COLLECT_TIME_BUDGET_MS=25000  COLLECT_MAX_PER_RUN=40
```

One-time: seed `0x6DCe` with ~\$1–2 of ETH for gas. After that it self-tops-up from WETH. Keep `TOKENS_GAS_WALLET` funded too.

## Railway cron setup (single cron)

The cron endpoints are HTTP routes on the tokens.fun deployment, guarded by
`Authorization: Bearer $CRON_SECRET`. One Railway Cron service drives the whole
fee flow by running `npm run cron:fee-pipeline`, which triggers the two routes in
order via `scripts/run-fee-pipeline.ts` — no on-chain logic is duplicated, it
just reuses the deployed, tested routes.

| Piece | Value |
|---|---|
| Railway config | `railway.fee-pipeline-cron.toml` |
| Command | `npm run cron:fee-pipeline` |
| Schedule | `0 */4 * * *` (every 4h) |
| Env vars | `APP_URL` (deployed base URL), `CRON_SECRET` |

### How the pipeline works

`run-fee-pipeline.ts` makes two authenticated GETs, in sequence, awaiting each:

1. **`/api/cron/collect-fees`** — `collectFees()` distributes each active token's
   LP-fee share (TOKEN + WETH) to the buyback wallet `0x6DCe`, then sweeps the
   tokens it just collected to WETH. Internally pre-filtered + time/count-bounded,
   so it never blows the serverless budget; leftovers roll to the next run.
2. **`/api/cron/sweep-fees`** — full reconcile: swaps **every** token held by the
   buyback wallet to WETH (keeping native ETH ≥ the gas floor) and forwards all
   WETH to `MINI_BUYBACK_DESTINATION`.

Step 2 runs even if step 1 fails — the reconcile is independent and still useful.
The script exits non-zero if **either** step returned a non-2xx, so a bad run
shows up red in Railway logs (and its alerts).

Step 1 already sweeps what it just collected; step 2 is the safety net that also
catches dust and anything a prior time-budgeted run deferred. Both on the same 4h
cadence costs only a few extra no-op swaps — cheap, and keeps everything in one
service.

### Steps

1. **New service → Empty Service** in the tokens.fun Railway project (or *New →
   GitHub Repo* pointing at this repo).
2. **Settings → Config-as-code path**: `railway.fee-pipeline-cron.toml`. This
   pulls in the build + `startCommand`.
3. **Settings → Cron Schedule**: `0 */4 * * *`. Railway reads the schedule from
   this field, not the toml (the toml comment only documents intent).
4. **Variables**: add
   - `APP_URL` = deployed app base URL, e.g. `https://tokens.fun`
   - `CRON_SECRET` = same value as the tokens.fun deployment
5. **Deploy.** The cron service starts on schedule, runs the pipeline to
   completion (exit 0 = success), then sleeps until the next tick.

Test locally before deploying:
```bash
APP_URL=https://tokens.fun CRON_SECRET=… npm run cron:fee-pipeline
```

> Splitting back into two crons: if you ever want the full sweep on a lighter
> cadence than collection, the building-block scripts still exist —
> `npm run cron:collect-fees` (`0 */4 * * *`) and `npm run cron:sweep-fees`
> (e.g. `45 13 * * *`) — each as its own Railway Cron service. The single
> pipeline is the default because it's one service to operate.

> The final WETH→MINI→burn is a separate concern: it runs on Vercel Cron
> (`/api/buyback` @ `0 14 * * *`) / earnkit, not this Railway cron.

## Run manually (npx)

```bash
# 1. Collect — pull a token's accrued LP fees into the buyback wallet (0x6DCe).
#    Single token, no DB lookup required:
npx tsx scripts/collect-token-fees-direct.ts <tokenAddress> --execute

# 2. Sweep — swap everything in the buyback wallet to WETH and forward to the destination.
npx tsx scripts/sweep-fees-now.ts
```

Drop `--execute` on the collect command for a gasless dry-run.

## Safety properties

- **Never crashes on scale:** collect pre-filters to tokens with fees (gasless reads), then is bounded by a time budget + per-run cap. Leftovers still have fees and are picked up next run.
- **Gas floor:** sweep keeps native ETH ≥ `$FEE_SWEEP_MIN_GAS_USD` (default \$0.50), auto-unwrapping WETH to top up, and stops rather than draining below it.
- **Fund-safe swaps:** each token's pool key is recomputed and verified against the stored `poolId`; unverifiable pools are skipped. Per-swap slippage protection.
- **Graceful when unconfigured:** no `MINI_BUYBACK_DESTINATION` → sweep no-ops; no `NEXT_PUBLIC_BUYBACK_WALLET` → launch falls back to the old split.

## Verify end-to-end

1. `npx tsx scripts/collect-token-fees-direct.ts <token> --execute` → TOKEN + WETH land in `0x6DCe`.
2. Set `MINI_BUYBACK_DESTINATION`, then `npx tsx scripts/sweep-fees-now.ts` → tokens swap to WETH, ETH stays ≥ \$2, WETH lands in the earnkit buyback wallet.
3. Confirm earnkit consumes the WETH → MINI → burn.

## Scope notes

- **Existing (already-launched) tokens are not covered** — beneficiaries are immutable, so only tokens launched after this change route 10% to `0x6DCe`.
- The cron iterates tokens in `deployed_tokens`; tokens whose deploy-time DB insert failed are skipped by the cron. Use `collect-token-fees-direct.ts` for those, or backfill the DB.
