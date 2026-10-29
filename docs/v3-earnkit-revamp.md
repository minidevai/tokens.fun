# tokens.fun v3: an extension of EarnKit (2026-10-28)

Owner rulings (2026-10-28):
- Clanker v4 stays until volume justifies our own hook.
- Fees after Clanker's 20%: creator 40 / EarnKit Safe 60. MINI's 10% ends.
- Launches come only from EarnKit (its deploy key), Base only.
- Old coins leave the UI; their fees were checked (only dust left, plus about $7 of WETH for the Safe on Arbitrum,
  which waits until a Safe is deployed there).
- Buying is a "Buy on Uniswap" link. No in-app swap.
- Privy goes (expensive; launches come from the agent, and claims are automatic).
- Delete after the new code is live: the tokens.fun-X-bot service, EarnKit's buyback-cron service, Robinhood and
  Arbitrum fee indexing.
- Costs stay flat or fall: free Alchemy, Railway Hobby, no new paid service.
- UI: design first (canvas https://claude.ai/artifact/MmmX8Q6rsyH7jqXmTW1a9z), then build.

## What stays

| Part | Why |
|---|---|
| `POST /api/v1/deploy` (EarnKit key, Base, 40/60) | EarnKit's launch rail. Keeps every 503 error string EarnKit matches |
| `GET /api/check-ticker` | EarnKit's ticker check |
| Fee indexer (`lib/fees`), Base only | Revenue truth for jenil.ai and the Safe stat |
| `deployed_tokens`, `users` (slim use), fee tables | Data the above read |
| Pages: `/`, `/coin/[address]`, `/terms`, `/privacy`, `/risk-disclosure`, `/token-creator-agreement` | EarnKit links the last two |
| OG image for a coin | The weekly post's card |

## What goes

Doppler, numeraires and stock tokens, Robinhood and Arbitrum, agents, apps and minidev, the X-bot paths, founders,
about, bot, x402, credits and top-up, sponsored and browser-signed launches, `/create`, MINI buyback and the fee
sweep, referral, the swap UI and Uniswap SDKs, profiles, Privy, Cloudinary, Pinata, Moralis, Neynar, Supabase,
Sentry, the Discord support route, analytics tables' writers, and the unused files.

## Decisions after the design round (2026-10-28)

- Design approved (canvas v19): dark page, centered "Back builders who ship." (hero line still open), "Launch" and
  "Launch yours via EarnKit", EarnKit-style leaderboard sortable by Volume / Mcap / Shipping, a pointer glow, no coins
  or strips. A row opens the builder's EarnKit page; there is no coin page.
- Coins are builder coins: one per builder, named after them, gated by proven shipping.
- Pairing: WETH (not $EARN, not USDC). Fees become USDC after payout (Safe batch now, converter wallet later).
- $EARN replaces MINI: its own Clanker v4 launch on Base, WETH-paired, 1-3% fees, 100% of the post-Clanker share to
  the Safe, 65% circulating. Launched by a one-off script; only on the owner's go.
- Claims: EarnKit's hourly ledger already harvests and claims (GitHub Actions, free); no Railway service ever ran
  tokens.fun's claim route. The route goes; EarnKit owns claiming.

## The flow

1. Builder adds EarnKit to their agent, connects, ships. EarnKit scores them weekly.
2. At the first proven moment on any of their projects, the agent offers their coin once ("$HANDLE").
3. Yes: EarnKit calls tokens.fun `POST /api/v1/deploy` (builder name, ticker from handle, proven wallet, X photo).
   Clanker v4 on Base, WETH, Safe 60 / builder 40.
4. The coin appears on tokens.fun's leaderboard; the row opens the builder's EarnKit page (token component: market cap,
   fees earned, Trade).
5. Every Monday the approved ship log becomes a one-tap X post whose card carries the coin and Shipping score.
6. Traders tap Trade (Uniswap, WETH pair). EarnKit's hourly job claims WETH to the Safe and the builder.
7. The Safe swaps WETH to USDC monthly and sends it to the bank.

## Left to build

tokens.fun
- T1 the page from the design (server-rendered, cached 15 min; the glow is the only client code).
- T2 leaderboard data: EarnKit coins from `deployed_tokens`, market data from DexScreener (free, cached), builder
  data (name, handle, photo, Shipping, page URL) from one EarnKit public read.
- T3 Trade = Uniswap link with the coin preselected.
- T4 empty state for launch day (0 builder coins): the table shows an invite row, not an empty box.
- T5 `/coin/<address>`: an EarnKit coin redirects to its builder's page; any other address goes home.
- T6 legal pages restyled (EarnKit links two of them); OG image.
- T7 (done in v4.1) delete the claim cron route; env cleanup (Privy, Sentry, Cloudinary, Pinata, Moralis, Supabase, minidev, Dune,
  Twitter, buyback, sponsored-launch variables).

EarnKit
- E1 accept the 60/40 split; launches Base only; claims drop MINI and the bonus wallet.
- E2 builder coins: one offer per builder (`coin_moments` keyed by builder), name and ticker from the builder,
  delete `token_offers` / `token_declines` and their flows.
- E3 token component on the builder page (market cap, fees earned, Trade).
- E4 public read for tokens.fun (builders with coins: handle, name, photo, Shipping, page URL).
- E5 the weekly post card shows the coin.
- E6 "Launch yours" from tokens.fun attributed (`?ref=tokensfun`).

$EARN
- R1 launch script (dry run on Base Sepolia first), owner's go for mainnet.
- R2 monthly Safe batch WETH to USDC (owner signs).

After go-live
- Delete the tokens.fun-X-bot and EarnKit buyback-cron services; drop Robinhood/Arbitrum variables from
  revenue-cron-tokens; cancel Privy.

Owner items: hero line; Resend domain verification; lawyer review (builder coins, $EARN airdrop); $EARN launch go;
optional Arbitrum Safe (about $7 waiting).

## Status (v4.1)

Shipped:
- New home page and leaderboard from the approved design (Volume / Mcap / Shipping, builder rows open EarnKit pages).
- `/coin/<address>` redirects an EarnKit coin to its builder's page; any other address goes home.
- Legal pages restyled; OG image.
- The claim cron route, its Railway config and helpers are deleted. EarnKit's hourly ledger claims for the Safe and builders.
- Unused public assets, `ENVIRONMENT_VARIABLES.md`, `lib/twitter.ts` and `lib/errors` removed. The README has the nine env vars.
- API surface is `check-ticker` and `v1/deploy` (guarded by `__tests__/security/routes.test.ts`).

## Go-live

1. EarnKit v4.0 must be live first, serving `/api/builder-tokens` with `EARNKIT_BUILDER_TOKENS=on`. Production EarnKit
   answers 404 on that route today; until it is on, the leaderboard is empty and `/coin/<address>` always goes home.
2. Set tokens.fun's `EARNKIT_DEPLOY_API_KEY` to exactly the value of EarnKit's `TOKENSFUN_DEPLOY_API_KEY`.
3. Keep the tokens.fun web service at one Railway replica: the launch lock (one deploy at a time from the gas wallet) is
   per process.
4. Merge the v4.1 PR and deploy.
5. Set `EARNKIT_URL` if EarnKit is not at its default URL.
6. Remove the now-unused Railway env vars: Privy, Sentry, Cloudinary, Pinata, Moralis, Supabase, minidev, Dune, Twitter,
   buyback, sponsored-launch, `DEPLOY_API_KEY`, and every `NEXT_PUBLIC_*` except the two optional ones the code still
   reads: `NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_ENABLE_LOGS`.
7. Delete the tokens.fun-X-bot service and any Railway cron services pointing at deleted scripts (fee-pipeline,
   refresh-revenue, clanker-fees).
8. Keep `revenue-cron-tokens` (the fee indexer, `railway.fee-index-cron.toml`) with only `BASE_RPC_URL` among the RPC vars.
   Its required env: `DATABASE_URL`, `ADMIN_WALLET_ADDRESS` (`lib/fees/config.ts` throws without it), `BASE_RPC_URL`,
   `EARNKIT_SAFE`; optional `PLATFORM_WALLETS_EXTRA`.
