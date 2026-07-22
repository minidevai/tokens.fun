# Robinhood Chain Toggle — Design Doc

**Branch:** `add-robinhood`
**Date:** 2026-07-23
**Status:** Approved scope, ready for implementation plan

**Goal:** Add a Base ⇄ Robinhood toggle on the home page. Flipping it filters the
token list to the active chain, points new launches at the active chain, and makes
trading, admin, charts, and market data work on Robinhood — one switch, everything shifts.

**Architecture:** Introduce a single per-chain registry (`lib/chains/registry.ts`) as
the source of truth for chain config (RPC, Clanker addresses, GeckoTerminal slug,
explorer, WETH). A client `ChainProvider` holds the active chain; a `ChainToggle`
component flips it. Reads filter by `deployedTokens.chainId`; launches pull addresses
from the registry and switch the wallet's network. Everything that currently hardcodes
`8453` reads from the registry instead.

**Tech stack:** Next.js App Router, Drizzle + Neon Postgres, viem, wagmi/Privy,
`clanker-sdk@4.2.18` (already ships Robinhood), GeckoTerminal (indexes Robinhood).

---

## 1. Context & feasibility

Verified facts (2026-07-23):

- **Robinhood Chain is live.** Arbitrum-based Ethereum L2, mainnet **chainId 4663**
  (testnet 46630), launched 2026-07-01. Permissionless contract deploys, fully EVM,
  Uniswap v4 live day one. RPC `https://rpc.mainnet.chain.robinhood.com`, explorer
  `https://robinhoodchain.blockscout.com` (Blockscout).
- **Clanker v4 is fully deployed on Robinhood.** Our installed `clanker-sdk@4.2.18`
  has the `clanker_v4_robinhood` deployment (factory `0xD3f2cC1731b7Fd17f28798835C2E02f0a1839A94`,
  dynamic-fee hook V2 `0x65efDF8Cce99b53C925DF878Df275Df21cB6E8Cc`, feeLocker
  `0x88db2340bE5991B2b5Fca2Baee39B5CE048Cd70c`, vault/devbuy/locker present). No SDK
  upgrade needed. Note `mevDescendingFees: true` and the hook address differs from
  Base's `0xd60D…068Cc` — the registry must carry the per-chain hook.
- **GeckoTerminal indexes Robinhood** (network id `robinhood`). Charts and mcap/volume
  work — no on-chain price fallback needed.
- **DB is half-ready.** `deployedTokens.chainId` already exists (`integer`, default
  `8453`). Migration `0017_add_chain_and_protocol.sql` landed on main. Robinhood tokens
  write `4663`; existing rows stay Base.
- **Blueprint exists.** The unmerged `feat/arbitrium` branch (commit `7947996`) already
  built this exact pattern for Arbitrum: `lib/chains/registry.ts`, `lib/chains/activeChain.ts`,
  `app/providers/ChainProvider.tsx`, `components/ChainToggle.tsx`, `hooks/useEnsureNetwork.ts`,
  chain-filtered token queries. It is heavily diverged from current main, so it is a
  **reference to adapt, not a cherry-pick.**

## 2. Locked decisions

| Decision | Choice | Rationale |
|---|---|---|
| Scope | Full parity: list + launch + trade + admin + charts + market data | Charts/data work via GeckoTerminal, so parity costs no more than a partial build |
| Default chain | **Base (8453)** | All existing tokens are Base; no regression for current users |
| Persistence | `localStorage` + `?chain=` URL param | Per-browser sticky choice; shareable Robinhood links open in Robinhood mode |
| Robinhood-mode list | Only `chainId = 4663` tokens | The core ask — "only robinhood deployed tokens appear" |
| X-bot / agent deploys | **Stay Base.** `/api/v1/deploy` unchanged | Toggle is a UI concept; the bot has no UI. Keeps the money-path API untouched. A `chainId` param can be added later. |
| Price fallback | **None** | GeckoTerminal covers Robinhood |

## 3. The chain registry (source of truth)

`lib/chains/registry.ts` — one entry per supported chain. Every module that currently
hardcodes `8453` reads from here by the active `chainId`.

```ts
export interface ChainConfig {
  chainId: number;                 // 8453 | 4663
  key: "base" | "robinhood";       // internal slug
  label: string;                   // "Base" | "Robinhood"
  viemChain: Chain;                // viem chain object (base | robinhood from clanker-sdk or defineChain)
  rpcUrl: string;                  // server RPC (env-overridable)
  geckoTerminalSlug: string;       // "base" | "robinhood" — chart + market-data
  explorerTxUrl: (h: string) => string;
  explorerTokenUrl: (a: string) => string;
  weth: `0x${string}`;             // pair/native-wrapped token
  // Clanker contracts we READ directly (SDK handles WRITES by client chain):
  clankerFactory: `0x${string}`;
  feeDynamicHook: `0x${string}`;   // Base 0xd60D…068Cc ; Robinhood 0x65efDF8C…E8Cc — used by computeV4PoolId
  feeLocker: `0x${string}`;        // per-recipient permissionless claim
  stateView: `0x${string}`;        // Uniswap v4 StateView — startingMarketCap / price reads
  // Trading (Uniswap v4) — sourced from Uniswap's per-chain deployment:
  uniV4PoolManager: `0x${string}`;
  uniV4UniversalRouter: `0x${string}`;
  permit2: `0x${string}`;
}

export const CHAINS: Record<number, ChainConfig> = { 8453: {…}, 4663: {…} };
export const SUPPORTED_CHAIN_IDS = [8453, 4663] as const;
export const DEFAULT_CHAIN_ID = 8453;
```

Clanker addresses come from the SDK's `CLANKERS` map (`clanker_v4` for Base,
`clanker_v4_robinhood` for 4663). Uniswap v4 addresses for Robinhood are sourced from
Uniswap's Robinhood deployment (to be confirmed during implementation — see Risks).

`lib/chains/activeChain.ts` — server-side helper to resolve a `ChainConfig` from a
`chainId` (throws on unsupported), used by API routes and read-model code.

## 4. Components & data flow

### 4a. Active-chain state (client)
- `app/providers/ChainProvider.tsx` — React context: `{ activeChainId, setActiveChainId, chain }`.
  Initializes from `?chain=` param, then `localStorage("tf.activeChain")`, then Base.
  Writes both on change. Mounted in `app/providers/providers.tsx`.
- `components/ChainToggle.tsx` — the switch (Base ⇄ Robinhood), placed at the top of the
  home page. Reads/sets `ChainProvider`. Server components receive the chain via the URL
  param (`?chain=`) so the first paint is correct (no flash of Base list on a Robinhood link).

### 4b. Reads filter by active chain
- `app/page.tsx` (home) — token/leaderboard queries add `where(eq(deployedTokens.chainId, active))`.
  `active` comes from `searchParams.chain` (server) mapped to a chainId; default 8453.
- `app/api/tokens/route.ts` — accept `?chainId=`; filter. Default 8453.
- `components/home/LeaderboardClient.tsx`, `components/home/Card.tsx` — pass through / display
  the chain (explorer links, chain badge on cards).

### 4c. Launch targets the active chain
- `components/create/CreateSection.tsx` — reads `activeChainId` from `ChainProvider`; shows
  which chain it will launch on.
- `hooks/useEnsureNetwork.ts` — generalize `useEnsureBaseNetwork` to ensure the wallet is on
  the active chain (prompt switch/add-network to 4663 with Robinhood params).
- `lib/launch/clankerConfig.ts` — replace hardcoded `BASE_CHAIN_ID` with the active chainId;
  pass it into the built config. The SDK selects Robinhood contract addresses automatically
  from the viem client's chain, so `clankerDeploy` mainly needs the client pointed at the
  active chain's RPC.
- `lib/launch/clankerDeploy.ts` — build viem public/wallet clients from the registry's
  `viemChain` + `rpcUrl` for the active chain.
- `app/api/save-deployment/route.ts` + `app/api/v1/deploy/route.ts` — persist `chainId`
  (save-deployment derives it from the request/active chain; v1/deploy stays 8453).
- `lib/server/verifyClankerRecipients.ts` — `computeV4PoolId`, `readClankerPoolId`,
  `readStartingMarketCapEth` take a `chainId` and read the registry's per-chain hook +
  StateView (Base's hook is hardcoded today → must come from the registry).

### 4d. Trading
- `app/lib/uniswap/baseSwap.ts` / `executeSwap.ts` — parameterize by chain: pull
  PoolManager / UniversalRouter / Permit2 / WETH from the registry. Uniswap v4 is live on
  Robinhood; addresses go in the registry.
- `components/SwapModel.tsx` — use the token's `chainId` (not a global Base assumption) for
  quotes, approvals, and the network-switch prompt.

### 4e. Charts + market data
- `components/coin/GeckoTerminal.tsx` — add `4663: "robinhood"` to `networkMap` (already
  `chainId`-driven).
- `app/api/cron/refresh-market-data/route.ts` — group tokens by `chainId`, and for each
  chain query GeckoTerminal `networks/<slug>/tokens/multi/...` with the registry slug. Drop
  the hardcoded `"base"` and the `pair.chainId !== "base"` DexScreener guard (make it
  per-chain; GeckoTerminal primary covers both).

### 4f. Admin / fee claims
- `hooks/useClankerAdmin.ts` + `lib/launch/clankerFees.ts` — read the token's `chainId`,
  build clients + FeeLocker/Multicall3 addresses from the registry. Claim-for-all,
  update-recipient, claim-vault all become chain-aware.

## 5. Edge cases

- **Shared Robinhood link opens in Base mode** → solved by `?chain=` param driving the
  server render + `ChainProvider` init.
- **User on Base wallet clicks Launch in Robinhood mode** → `useEnsureNetwork` prompts
  add/switch to 4663 before deploy; block deploy until switched.
- **Coin page for a Robinhood token reached directly (no toggle context)** → coin/admin
  pages read the token's own `chainId` from the DB row, never the global toggle. The toggle
  only governs the home list + the launch target.
- **Empty Robinhood list on day one** → show a clean "No tokens launched on Robinhood yet —
  be the first" empty state, not a spinner.
- **Existing Base tokens** → untouched; all read `chainId=8453` via the default.
- **Robinhood dynamic hook differs** (`0x65efDF8C…` vs Base `0xd60D…`) → `computeV4PoolId`
  MUST use the registry hook, or the derived poolId is wrong and the chart breaks.

## 6. Risks & unknowns

1. **Uniswap v4 addresses on Robinhood** — need the exact PoolManager / UniversalRouter /
   Permit2 for 4663 to wire trading. Source from Uniswap's Robinhood deployment docs during
   implementation; if unavailable, trading ships in a fast-follow and launch/list/charts go first.
2. **RPC reliability** — `rpc.mainnet.chain.robinhood.com` is new; make it env-overridable
   (`ROBINHOOD_RPC_URL`) so we can swap to a provider (Alchemy/QuickNode) if it's flaky.
3. **GeckoTerminal freshness** — indexing lag on a 3-week-old chain may delay first-chart
   appearance; acceptable, self-heals.

## 7. Out of scope (v1)

- Bot/agent launches on Robinhood (stays Base).
- More than two chains (registry is N-ready, but UI ships Base + Robinhood only).
- Cross-chain views (a combined "all chains" list) — toggle is exclusive.
- Testnet (46630) support.

## 8. Testing

- **Unit:** `lib/chains/registry` (every chain resolves, unsupported throws);
  `computeV4PoolId` with the Robinhood hook reproduces a known Robinhood pool's poolId;
  `activeChain` resolution.
- **Read filtering:** `/api/tokens?chainId=4663` returns only Robinhood rows;
  home query respects `?chain=`.
- **Launch (integration, manual on-chain):** deploy one real Robinhood token from the UI;
  verify split 50/40/10, dynamic hook, poolId persisted, chart renders, mcap populates.
- **Regression:** all existing Base tests stay green; Base launch/trade/admin unchanged.
- Type-check + lint clean; security suite green.

## 9. Handoff

Implementation proceeds via the `superpowers:writing-plans` skill → task-by-task plan
saved to `docs/superpowers/plans/2026-07-23-robinhood-chain-toggle.md`. Post-implementation:
`codex review` on the diff (per repo CLAUDE.md) before shipping.
