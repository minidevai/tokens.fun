# Arbitrum Chain Support — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Arbitrum One (42161) as a third deployable chain on tokens.fun, at full parity with Base — user-signed launches, sponsored/free launches, trading, charts, holders, toggle, badges. Dynamic fees are the default on Arbitrum (verified on-chain).

**Architecture:** The per-chain registry (`lib/chains/registry.ts`) is already the single source of truth (built during the Robinhood work, 2026-07-23). Adding a chain is "one entry" plus fixing the few call sites that still hardcode the two-chain union. Everything registry-driven (toggle, badges, holders, fee model, most API routes) inherits Arbitrum for free.

**Tech Stack:** Next.js App Router, Drizzle + Neon, viem + ethers, wagmi/Privy, `clanker-sdk@4.2.18` (Clanker v4 on Arbitrum), GeckoTerminal, Moralis.

**Surface:** 🔴 MONEY SURFACE — token deployment, gas-wallet sponsorship, on-chain writes. Requires a named human engineer review before merge (see CLAUDE.md → Human review on money surfaces). PR opens as draft.

## Global Constraints

- Default chain stays **Base (8453)**. Existing Base/Robinhood behavior must not regress.
- The X-bot deploy path (`app/api/v1/deploy/route.ts`) stays Base — do not add a chain param there.
- Financial rules: never trust the client. Any client `chainId` is validated against `SUPPORTED_CHAIN_IDS`; on-chain verification stays authoritative. Sponsored eligibility is server-decided.
- Sponsored budget is a **single shared pool** across all chains (decision 2026-08-03). The existing `SPONSOR_GLOBAL_DAILY_CAP` / `SPONSOR_CAP_PER_TWITTER` are chain-agnostic and already cover Arbitrum — no cap code changes.
- Coin/admin pages read a token's OWN `chainId` from its DB row, never the global toggle.
- Branding scope = minimal: add the Arbitrum logo + label + badge. No accent repaint.
- **Asset (user-provided):** `public/images/arbitrum.png`. If absent at build, `<ChainBadge/>` falls back to label text — nothing breaks.
- No Claude co-author in commits. `git add` named files only (never `-A`). Do not push/merge before the user verifies; open PR as **draft**.
- Concrete Arbitrum addresses — verified on-chain 2026-08-03 (live bytecode + deploy simulation), used verbatim in Task 1:

| | Base (8453, existing) | Arbitrum (42161, NEW) |
|---|---|---|
| RPC (server) | Alchemy `base-mainnet` | Alchemy `arb-mainnet` (env `ARBITRUM_RPC_URL`); public fallback `https://arb1.arbitrum.io/rpc` |
| Explorer | basescan.org | `https://arbiscan.io` |
| WETH | `0x4200…0006` | `0x82aF49447D8a07e3bd95BD0d56f35241523fBab1` |
| Clanker v4 factory (SDK-internal) | `0xE85A…83a9` | `0xEb9D2A726Edffc887a574dC7f46b3a3638E8E44f` |
| Clanker LpLocker | `0x63D2…3496` | `0xF3622742b1E446D92e45E22923Ef11C2fcD55D68` |
| Clanker Vault | `0x8E84…DF6C` | `0xa1da0600Eb4A9F3D4a892feAa2c2caf80A4A2f14` |
| Clanker FeeLocker | `0xF362…5D68` | `0x92C0DCbAba17b0F5f3a7537dA82c0F80520e4dF6` |
| Fee hook ENABLED (poolHook) | `0xd60D…068Cc` (dynamic) | `0xFd213BE7883db36e1049dC42f5BD6A0ec66B68cC` (dynamic) |
| Static hook (not used; reference) | — | `0xf7aC669593d2D9D01026Fa5B756DD5B4f7aAa8Cc` |
| Uni v4 PoolManager | `0x4985…2b2b` | `0x360e68faccca8ca495c1b759fd9eee466db9fb32` |
| Uni v4 UniversalRouter | `0x6ff5…9b43` | `0xa51afafe0263b40edaef0df8781ea9aa03e381a3` |
| Uni v4 Quoter | `0x0d5e…048d` | `0x3972c00f7ed4885e145823eb7c655375d275a1c5` |
| Uni v4 StateView | `0xa3c0…7a71` | `0x76fd297e2d437cd7f76d50f01afe6160f86e9990` |
| Permit2 (canonical) | `0x0000…8BA3` | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| GeckoTerminal slug | `base` | `arbitrum` |
| Moralis chain | `base` | `arbitrum` (confirm with key in build) |
| feeType | dynamic | **dynamic** |

**Fee-model proof (spike, 2026-08-03):** Built a real `deployToken` for chain 42161 and ran `simulateContract` on the live Arbitrum RPC. `FEE_CONFIGS.Dynamic3` embeds the dynamic hook `0xFd21…68cC` and **simulates OK** (returns a token address); `StaticBasic` also OK. So dynamic fees are enabled on Arbitrum's factory (unlike Robinhood, where the dynamic hook reverts `HookNotEnabled`). Dynamic is the default.

---

## File Structure

- **Modify:**
  - `lib/chains/registry.ts` — add `CHAINS[42161]`; extend `key` union (+`"arbitrum"`), `SUPPORTED_CHAIN_IDS`, `isSupportedChain` return type (+`| 42161`), `CHAIN_BY_KEY`.
  - `lib/chains/activeChain.ts` — make `chainKeyToId` generic via `CHAIN_BY_KEY` (an `"arbitrum"` key currently falls back to Base).
  - `app/providers/providers.tsx` — derive `supportedChains` from `SUPPORTED_CHAIN_IDS` so the wallet can switch to Arbitrum.
  - `lib/launch/gasWalletDeploy.ts` — add `RPC_FALLBACKS[42161]`.
  - `lib/launch/clankerConfig.ts` — fix stale comment (Robinhood dynamic hook exists but is not enabled; Arbitrum dynamic IS enabled). No logic change (feeType branch already generic).
- **Create:**
  - `lib/chains/__tests__/registry.arbitrum.test.ts` (or extend the existing registry test)
  - `lib/chains/__tests__/activeChain.test.ts` (if not present)
- **Asset (user-provided):** `public/images/arbitrum.png`.
- **Env / ops (not code):** `ARBITRUM_RPC_URL`, `NEXT_PUBLIC_ARBITRUM_RPC_URL` (optional; falls back to public); fund the gas wallet `0xA2a2264a811A1e4FbDc7049fEbb285E0887e9f00` with ETH on Arbitrum.

---

## Test list (write first, Phase 5)

1. `isSupportedChain(42161) === true`; `SUPPORTED_CHAIN_IDS` contains 42161; `DEFAULT_CHAIN_ID` still 8453.
2. `getChain(42161)` returns Arbitrum config with the exact verified WETH, poolHook, uniPoolManager, feeType `"dynamic"`, geckoTerminalSlug `"arbitrum"`, moralisChain `"arbitrum"`.
3. `getChain(42161).weth` is a valid checksummed address; all address fields match the verified table (guards against copy-paste corruption on a money path).
4. `chainKeyToId("arbitrum") === 42161`; `chainKeyToId("robinhood") === 4663`; `chainKeyToId("base") === 8453`; `chainKeyToId(null) === 8453`; `chainKeyToId("garbage") === 8453`.
5. `buildClankerConfig({ chainId: 42161, … })` selects `FEE_CONFIGS.Dynamic3` (not StaticBasic) and sets sniperFees.
6. `providers` supportedChains includes the Arbitrum viemChain (id 42161) — assert the derived list length/ids.
7. Regression: `getChain(4663).feeType === "static"` and `buildClankerConfig({chainId:4663})` still selects `StaticBasic`.
8. Sponsored row builder / gasWalletDeploy resolves an RPC for 42161 (RPC_FALLBACKS has 42161).

Each must fail first (mutation check: flip the value it protects and watch it go red).

---

## Task 1: Add Arbitrum to the chain registry

**Files:** Modify `lib/chains/registry.ts`; Create/extend `lib/chains/__tests__/registry.arbitrum.test.ts`.

RED → add the failing registry tests (list items 1–3, 7). GREEN → add the `CHAINS[42161]` entry with the verified addresses, `import { arbitrum } from "viem/chains"`, extend `key` union, `SUPPORTED_CHAIN_IDS`, `isSupportedChain` return type, `CHAIN_BY_KEY`. Set `poolHook` = dynamic hook, `feeType: "dynamic"`, `moralisChain: "arbitrum"`, `geckoTerminalSlug: "arbitrum"`, explorer = arbiscan.io, rpcUrl resolution mirroring Base (NEXT_PUBLIC_ARBITRUM_RPC_URL → ARBITRUM_RPC_URL → Alchemy arb-mainnet → public arb1). Commit.

## Task 2: Make chainKeyToId generic

**Files:** Modify `lib/chains/activeChain.ts`; Create `lib/chains/__tests__/activeChain.test.ts`.

RED → test list item 4 (arbitrum key must map to 42161, unknown → Base). GREEN → rewrite `chainKeyToId` to look up `CHAIN_BY_KEY[key]?.chainId ?? DEFAULT_CHAIN_ID`. Update the doc comment. Commit.

## Task 3: Wallet can switch to Arbitrum (providers)

**Files:** Modify `app/providers/providers.tsx`; test list item 6.

RED → assert the derived supportedChains list contains 42161. GREEN → replace the hardcoded `[CHAINS[8453].viemChain, CHAINS[4663].viemChain]` with `SUPPORTED_CHAIN_IDS.map((id) => CHAINS[id].viemChain)`. Commit.

## Task 4: Sponsored path RPC + fee comment

**Files:** Modify `lib/launch/gasWalletDeploy.ts`, `lib/launch/clankerConfig.ts`; test list items 5, 8.

RED → test that a Dynamic3 config is chosen for 42161 and that RPC_FALLBACKS has 42161. GREEN → add `RPC_FALLBACKS[42161] = ["https://arb1.arbitrum.io/rpc"]`; fix the stale comment. Commit.

## Task 5: Manual/integration verification (no merge)

- Fund gas wallet on Arbitrum; set env.
- Local: toggle shows Arbitrum; connect wallet; user-signed launch on Arbitrum lands (dynamic fee hook).
- Sponsored launch on Arbitrum via gas wallet lands and is eligible under the shared cap.
- Coin page renders GeckoTerminal (slug arbitrum) + holders (Moralis arbitrum).
- Confirm Moralis returns holders for an Arbitrum token (the one unknown needing the live key).

---

## Risks & fallbacks

- **Moralis Arbitrum holders** — only unknown left. Fallback: if Moralis rejects `"arbitrum"`, wire a Blockscout/Arbiscan holders path like Robinhood's (`blockscoutApiBase`). Low risk; Moralis indexes Arbitrum mainnet.
- **Gas wallet unfunded on Arbitrum** — sponsored launch 500s. Mitigation: fund before enabling; the sponsored route already fails closed.
- **Uniswap v4 addresses** — verified live bytecode + correct sizes; final confirmation is a real quote during Task 5.

## Rollback

- Remove 42161 from `SUPPORTED_CHAIN_IDS` (toggle drops it, `isSupportedChain` rejects it, sponsored/save reject it). The entry can stay in `CHAINS` harmlessly. One-line revert.
