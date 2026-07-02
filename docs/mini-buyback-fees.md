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

## Railway cron setup

The cron endpoints are HTTP routes on the tokens.fun deployment, guarded by
`Authorization: Bearer $CRON_SECRET`. Railway invokes them on a schedule.

Create two Railway **Cron** services (Settings → Cron Schedule), each running a
one-shot command that curls the endpoint:

**collect-fees — every 4 hours** (`0 */4 * * *`):
```bash
curl -fsS -X GET https://tokens.fun/api/cron/collect-fees \
  -H "Authorization: Bearer $CRON_SECRET"
```

**sweep-fees (full reconcile) — twice daily** (`30 */12 * * *`):
```bash
curl -fsS -X GET https://tokens.fun/api/cron/sweep-fees \
  -H "Authorization: Bearer $CRON_SECRET"
```

Set `CRON_SECRET` as a Railway variable on these services (same value as the
tokens.fun deployment). `collect-fees` already triggers the sweep at its end, so
`sweep-fees` is only a safety reconcile for leftovers.

> Alternative: if the cron service has the repo + env, run the scripts directly
> instead of curl — `npx tsx scripts/sweep-fees-now.ts`. The curl approach is
> simpler and reuses the deployed code.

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
