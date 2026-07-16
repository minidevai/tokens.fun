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

Seed `0x6DCe` with ~\$5–10 of ETH for gas and **keep it topped up** — this is ongoing, not one-time. While it stays above the \$2 floor, no fees are ever converted to gas. If it dips below, the sweep unwraps a little WETH to self-heal; at exactly \$0 it cannot recover and needs manual funding. Keep `TOKENS_GAS_WALLET` funded too.

## Railway cron setup (single cron)

**One** Railway Cron service drives the fee flow by running
`npm run cron:fee-pipeline` → `scripts/collect-and-sweep.ts`. It talks to Base
**directly** — it does not call the app's HTTP routes, so it needs no running
server, no `APP_URL`, no `CRON_SECRET`, and it isn't bound by the routes' 60s
serverless `maxDuration`. It does need the chain keys.

| Piece | Value |
|---|---|
| Railway config | `railway.fee-pipeline-cron.toml` |
| Command | `npm run cron:fee-pipeline` |
| Schedule | `0 14 * * 5` (weekly, Friday 14:00 UTC / 09:00 EST) |
| Env vars | `DATABASE_URL`, `ALCHEMY_API_KEY`\|`BASE_RPC_URL`, `BUYBACK_WALLET_PRIVATE_KEY`, `MINI_BUYBACK_DESTINATION` |

### How the pipeline works

`collect-and-sweep.ts` runs two steps in-process, awaiting each:

1. **collect** (`lib/services/feeCollectService.ts`) — `collectFees(poolId)` on each
   active token's hook, signed by the buyback wallet `0x6DCe`, so its LP-fee share
   (TOKEN + WETH) is distributed to it. Each token is simulated first, so tokens
   with no accrued fees cost only a gasless read. A token that reverts is logged and
   skipped — its fees stay put for the next run rather than failing the whole pass.
2. **sweep** (`lib/services/feeSweepService.ts`) — swaps **every** token held by the
   buyback wallet to WETH (keeping native ETH ≥ the gas floor) and forwards all WETH
   to `MINI_BUYBACK_DESTINATION`.

The script exits non-zero if the sweep fails, so a bad run shows up red in Railway
logs (and its alerts).

**The burn is not ours.** earnkit swaps the WETH sitting in
`MINI_BUYBACK_DESTINATION` → MINI and burns it, on its own schedule and config.
Nothing in this repo drives that step.

> `/api/buyback` and its `checkAndExecuteBuyback()` service still exist, but nothing
> schedules them — the sweep forwards WETH *out of* `0x6DCe` to earnkit, while that
> route reads WETH *from* `0x6DCe`, so it would find an empty wallet and skip. Don't
> re-add it to a scheduler expecting it to do anything.

**Weekly-cadence note:** the direct script has no per-run token cap (unlike the
`/api/cron/collect-fees` route, which is bounded by `COLLECT_MAX_PER_RUN` /
`COLLECT_TIME_BUDGET_MS` to fit the serverless budget). The sweep still has a
120s time budget; anything deferred keeps its fees and is picked up next run —
which at a weekly cadence is a week out.

### Steps

1. **New service → Empty Service** in the tokens.fun Railway project (or *New →
   GitHub Repo* pointing at this repo).
2. **Settings → Config-as-code path**: `railway.fee-pipeline-cron.toml`. This
   pulls in the build + `startCommand`.
3. **Settings → Cron Schedule**: `0 14 * * 5`. Railway reads the schedule from
   this field, not the toml (the toml comment only documents intent).
4. **Variables**: add the same values the app deployment uses —
   - `DATABASE_URL`
   - `ALCHEMY_API_KEY` (or `BASE_RPC_URL`)
   - `BUYBACK_WALLET_PRIVATE_KEY`
   - `MINI_BUYBACK_DESTINATION`
5. **Deploy.** The cron service starts on schedule, runs the pipeline to
   completion (exit 0 = success), then sleeps until the next tick.

Unlike the HTTP-trigger approach, this service signs transactions itself, so it
holds `BUYBACK_WALLET_PRIVATE_KEY`. That's the trade for not needing a reachable
server.

Test locally before deploying — this is the exact command Railway runs:
```bash
npm run cron:fee-pipeline
```
It reads `.env.local` / `.env`, so no env prefix is needed if those are set. It
moves real funds; there is no dry-run flag.

> Building blocks: `npm run cron:collect-fees` / `npm run cron:sweep-fees` still
> exist, but they are **HTTP triggers** — they fetch `$APP_URL` and need a running
> server plus `CRON_SECRET`. They are not what the cron uses. If `APP_URL` points at
> `http://localhost:3000` with no dev server up, they fail with `fetch failed`
> before doing any on-chain work.

> `vercel.json` no longer schedules `/api/buyback` — that moved here. Vercel Cron
> still owns `/api/cron/refresh-market-data` (`*/10 * * * *`), which is unrelated.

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
- **Gas floor:** sweep keeps native ETH ≥ `$FEE_SWEEP_MIN_GAS_USD` (default \$2), auto-unwrapping WETH to top up, and stops rather than draining below it.
- **Fees are not a gas source in normal operation:** `ensureGasReserve` returns immediately while native ETH ≥ the floor, so it never touches WETH. Keep `0x6DCe` funded externally and **100% of swept WETH reaches the destination**. The WETH→ETH unwrap (to `$FEE_SWEEP_GAS_TOPUP_USD`, default \$5) is an emergency backstop that only fires once the wallet has already fallen below the floor — it converts a few dollars of fees to self-heal rather than stalling the pipeline until someone notices.
- **The one unrecoverable state:** the final forward sends **100%** of WETH out, so between runs the wallet holds only native ETH. If that reaches exactly \$0 there is no WETH left to unwrap and the sweep cannot recover on its own — it fails loudly and needs manual funding. That's the case the floor exists to stay away from.
- **Fund-safe swaps:** each token's pool key is recomputed and verified against the stored `poolId`; unverifiable pools are skipped. Per-swap slippage protection.
- **Graceful when unconfigured:** no `MINI_BUYBACK_DESTINATION` → sweep no-ops; no `NEXT_PUBLIC_BUYBACK_WALLET` → launch falls back to the old split.

## Verify end-to-end

1. `npx tsx scripts/collect-token-fees-direct.ts <token> --execute` → TOKEN + WETH land in `0x6DCe`.
2. Set `MINI_BUYBACK_DESTINATION`, then `npx tsx scripts/sweep-fees-now.ts` → tokens swap to WETH, ETH stays ≥ \$2, WETH lands in the earnkit buyback wallet.
3. Confirm earnkit consumes the WETH → MINI → burn.

## Scope notes

- **Existing (already-launched) tokens are not covered** — beneficiaries are immutable, so only tokens launched after this change route 10% to `0x6DCe`.
- The cron iterates tokens in `deployed_tokens`; tokens whose deploy-time DB insert failed are skipped by the cron. Use `collect-token-fees-direct.ts` for those, or backfill the DB.
