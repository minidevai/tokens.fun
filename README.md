# tokens.fun

tokens.fun is the market for EarnKit builder tokens on Base.
Each builder who ships gets one token, named after them, launched on Clanker v4 and paired with WETH.
Launches happen only through EarnKit, which calls `POST /api/v1/deploy` with its key; there is no launch form here.
Fees after Clanker's 20% split 60 to the EarnKit Safe and 40 to the builder, and EarnKit's hourly ledger claims them.
The site is a leaderboard of builder tokens (sort by Volume, Mcap or Shipping); a row opens the builder's EarnKit page.

## Environment

Nine variables: the first seven for the web service, the last two for the fee indexer only.

- `DATABASE_URL`: Postgres connection string (Neon) for tokens and the fee ledger.
- `ALCHEMY_API_KEY`: Alchemy key, used to build the Base RPC URL when `BASE_RPC_URL` is not set.
- `BASE_RPC_URL`: Base mainnet RPC URL for deploys and the fee indexer.
- `TOKENS_GAS_WALLET_PRIVATE_KEY`: private key of the wallet that pays gas to deploy tokens.
- `EARNKIT_DEPLOY_API_KEY`: shared secret EarnKit sends to call `/api/v1/deploy` and `/api/check-ticker`.
- `EARNKIT_SAFE`: address of the EarnKit Safe that receives the platform share of fees.
- `EARNKIT_URL`: base URL of EarnKit for builder pages and the public read (defaults to the production EarnKit site).
- `ADMIN_WALLET_ADDRESS`: primary platform wallet address (fee indexer only).
- `PLATFORM_WALLETS_EXTRA`: optional comma-separated extra platform wallets (fee indexer only).

## Develop

`npm install`, then `npm run dev`. Tests: `npx vitest run`. Build: `npm run build`.
