# Aerodrome-routed tokenized-stock numeraires — scope

**Status:** SCOPE (not started). Follow-up to the NVDAc launch (#98–#108).
**Goal:** Support the high-volume Coinbase tokenized stocks (TSLAc, GOOGLc, AMZNc,
AAPLc) as launch numeraires with every feature working — creation, buy, sell,
claim fees, chart — the same way NVDAc does today.

---

## Why this is a project, not a registry entry

NVDAc works because it is the one Coinbase stock with a real **Uniswap v4** USDC
pool (`0xb21769…`, hookless, fee 9900 / tickSpacing 99, ~$139K, verified on-chain).
Our entire trade pipeline is Uniswap v4 — Universal Router + PoolManager +
StateView + V4 Quoter — and the numeraire model assumes a v4 bridge pool
(`bridgePoolKeyFor`, `ethUsdcOnRampPoolKey`, `buildSwapPlan`, `numeraireDrainRoute`).

The other stocks' liquidity is on **Aerodrome Slipstream** (a Uniswap-v3-fork CL
DEX), not Uniswap v4. Verified 2026-09-15 (all 8-dp Coinbase B20 `0xef` tokens):

| Stock | Token | Deepest pool | 24h vol | DEX |
|---|---|---|---|---|
| GOOGLc | `0xb2000000000000000000002d0ba3164cc74f58b7` | $1.93M | $10.0M | Aerodrome Slipstream |
| AMZNc | `0xb200000000000000000000d9192b6b456483c2e8` | $0.99M | $3.8M | Aerodrome Slipstream |
| TSLAc | `0xb2000000000000000000001e800a7f5189430cd0` | $0.78M | $2.5M | Aerodrome Slipstream |
| AAPLc | (Coinbase B20) | $40K | ~$0 | Uniswap v4 (dead) |
| NVDAc | `0xb20000000000000000000078ee7ce2fe4908108c` | live | — | **Uniswap v4** ✅ |

A sweep of every common fee/tickSpacing tier (USDC and WETH) on Uniswap v4 for
TSLAc/GOOGLc/AMZNc returned **empty pools**. So a coin paired against, say, TSLAc
would need to route `ETH → USDC (v4 on-ramp) → TSLAc (Aerodrome CL) → coin (v4)` —
spanning **two DEXes in one swap**, which no single router does today.

## Aerodrome Slipstream — the pieces we'd integrate

Base mainnet (verify each on Basescan before use):
- SwapRouter: `0xBE6D8f0d05cC4be24d5167a3eF062215bE6D18a5`
- QuoterV2: `0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0`
- CLFactory: `0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A`
- NonfungiblePositionManager: `0x827922686190790b37229fd06084350E74485b72`
- MixedQuoter: `0x0A5aA5D3a4d28014f967Bf0f29EAA3FF9807D5c6`

Slipstream keys pools by `(token0, token1, tickSpacing)` — **tickSpacing, not a
fee tier** (the fee is derived). Pool address = `CLFactory.getPool(t0,t1,ts)`.
`exactInputSingle` / `exactInput` on the SwapRouter is v3-shaped (path is
`abi.encodePacked(tokenIn, tickSpacing, tokenOut, …)`, note **int24 tickSpacing**
in the path, not uint24 fee).

## The core decision: how to cross DEXes atomically

Three viable mechanisms — pick one before building:

1. **Custom cross-DEX periphery router (recommended for control).** Deploy a
   minimal contract with `exactInput(ETH → coin)` that chains: v4 (ETH→USDC) →
   Aerodrome CL (USDC→stock) → v4 (stock→coin), holding intermediates internally
   and enforcing a single `amountOutMinimum`. Pros: atomic, one signature, exact
   slippage control, reuses our verified v4 legs. Cons: a new deployed contract on
   the money path — needs an audit/review and a canary. This is the biggest risk
   and the biggest lever.

2. **DEX aggregator API (0x / Odos / KyberSwap) for the ETH↔stock leg.** The
   aggregator natively spans Aerodrome + Uniswap for `ETH ⇄ stock`; we still do the
   `stock ⇄ coin` v4 hop ourselves (the coin is a fresh Clanker pool no aggregator
   indexes). Composed as: buy = aggregator(ETH→stock) then v4(stock→coin). Pros: no
   Aerodrome contract code to hand-roll, best price across all venues. Cons: needs
   a custom atomic wrapper anyway (or a 2-step UX), an external quote API dependency
   on the trade path, and API-shaped routing replaces our hand-encoded plans.

3. **Aerodrome-only, restructure the pairing.** Not applicable without changing the
   product (the coin↔stock pool is Uniswap v4 by Clanker construction). Listed only
   to rule out.

**Recommendation:** prototype **(1)** and **(2)** far enough to compare a real
`ETH→TSLAc→coin` quote + execution on a canary, then commit. (1) gives the cleanest
long-term UX; (2) may ship faster and price better. Do NOT pick blind.

## Work breakdown (once the mechanism is chosen)

The numeraire model already carries most of the abstraction; the work is teaching
each generic step a second DEX.

1. **Registry model** — add a `bridgeDex: "uniswap-v4" | "aerodrome-cl"` (default
   v4) to `Numeraire.priceSource`, plus the Aerodrome pool descriptor
   (`tickSpacing`, verified pool address). `bridgePoolKeyFor` branches on it.
   Register TSLAc/GOOGLc/AMZNc/AAPLc as `experimental` first.
2. **Quote** — `getBaseQuote` / the drain quote must call Aerodrome QuoterV2 for
   Aerodrome hops. Add an `aerodromeQuote()` alongside the v4 Quoter path; the
   multi-hop quote becomes DEX-aware per hop.
3. **Buy/sell routing** — `buildRoute`/`buildSwapPlan` must emit the chosen
   cross-DEX mechanism's calldata (custom router, or aggregator + v4 wrapper)
   instead of a single Universal Router plan. This is the heart of the work.
4. **Fee drain** — `numeraireDrainRoute` + `swapNumeraireToEth` must drain a
   stock via Aerodrome (`stock → USDC` CL, then the existing v4 `USDC → ETH`
   on-ramp — this leg is naturally cross-DEX and a good first proving ground since
   it has no coin hop).
5. **Price display** — `coinUsdViaNumeraire` / `numeraireCoinSeries` read the
   stock's USD via its pool; point the numeraire-USD leg at the Aerodrome pool
   (QuoterV2 or slot0-equivalent) instead of the v4 StateView.
6. **Chart** — GeckoTerminal already indexes the Aerodrome pools deeply (that's
   where the volume is), so `chartPoolIdFor` needs to hand the embed the
   **Aerodrome pool address** for a stock-paired coin, not a derived v4 poolId.
   Likely the *easiest* feature to get working.
7. **Clanker config** — confirm a coin can be launched paired to these stocks
   (Clanker creates the coin↔stock v4 pool regardless of where the stock's own
   liquidity sits). `VERIFIED_NUMERAIRE_DECIMALS` already includes 8.

## Verification strategy (money path — do all of these)

- Per stock: verify B20 metadata (`name`/`symbol`/`decimals`/`0xef`), then find and
  PIN the Aerodrome CL pool via `CLFactory.getPool` (fail closed if it doesn't
  match the deep pool GeckoTerminal shows), and record depth/volume thresholds.
- `eth_call`-simulate the full `ETH→stock→coin` buy and `coin→stock→ETH` sell on a
  canary coin against live Base state (the method used for NVDAc), for whichever
  mechanism is chosen.
- Simulate the fee drain `stock→USDC→ETH` from the buyback wallet.
- Launch a real canary coin against one stock (TSLAc) and run the full loop before
  flipping any to `live`.

## Risks / unknowns

- **New deployed contract (mechanism 1)** on the money path — highest risk; needs
  review + canary + a kill switch.
- **External aggregator dependency (mechanism 2)** on the trade path — rate limits,
  quote/exec drift, and it won't route the fresh coin hop.
- **Aerodrome CL pool identity** — Slipstream pools are factory-deployed contracts,
  not derivable v4 poolIds; we must read+pin `getPool` and guard against a wrong
  tickSpacing pointing at a thin pool.
- **Cross-DEX slippage** — two venues, two price moves between quote and fill;
  the single `amountOutMinimum` must bound the whole path.
- **Liquidity migration** — if Coinbase/MMs later seed Uniswap v4 pools for these
  stocks, the v4 path (NVDAc-style) becomes available and simpler; worth a periodic
  re-check before committing to the Aerodrome build.

## Not doing
- Seeding our own pools (explicit product decision).
- Supporting stocks with no deep pool on any Base DEX (META/MSFT/COIN/HOOD have
  none yet — revisit when liquidity appears).
