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
| Clanker claim cron (`cron/collect-clanker-fees`), Base only | Sends the Safe's and creators' WETH; nothing to claim by hand |
| Fee indexer (`lib/fees`), Base only | Revenue truth for jenil.ai and the Safe stat |
| `deployed_tokens`, `users` (slim use), fee tables | Data the above read |
| Pages: `/`, `/coin/[address]`, `/terms`, `/privacy`, `/risk-disclosure`, `/token-creator-agreement` | EarnKit links the last two |
| OG image for a coin | The weekly post's card |

## What goes

Doppler, numeraires and stock tokens, Robinhood and Arbitrum, agents, apps and minidev, the X-bot paths, founders,
about, bot, x402, credits and top-up, sponsored and browser-signed launches, `/create`, MINI buyback and the fee
sweep, referral, the swap UI and Uniswap SDKs, profiles, Privy, Cloudinary, Pinata, Moralis, Neynar, Supabase,
Sentry, the Discord support route, analytics tables' writers, and the unused files.

## EarnKit side

- `EARNKIT_SPLITS_BPS` accepts `[6000, 4000]`.
- `CHAIN_IDS` for launches: Base only.
- `bonus-ledger.ts`: no MINI claims.
- Coin pages read the builder (name, X, avatar, score, streak, latest approved week, Highlights) from one EarnKit
  public read.

## Order

1. Design approval (owner).
2. tokens.fun backend: 40/60 EarnKit-only deploy route; claim cron and indexer Base only; delete everything listed.
3. EarnKit: accept 40/60, Base only, no MINI claims, the public builder read for coin pages.
4. tokens.fun UI from the approved design.
5. Deploy both; launch nothing real; verify pages, cron and indexer.
6. Delete the three Railway services' jobs above.
