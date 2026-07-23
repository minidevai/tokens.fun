# Robinhood Chain Toggle — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Base ⇄ Robinhood toggle on the home page. One switch shifts the token list, new-launch target, trading, admin, charts, and market data between chains.

**Architecture:** A per-chain registry (`lib/chains/registry.ts`) is the single source of truth. A client `ChainProvider` holds the active chain; `ChainToggle` flips it. Reads filter by `deployedTokens.chainId`; launches read addresses from the registry and switch the wallet's network. Everything that hardcodes `8453` reads the registry instead.

**Tech Stack:** Next.js App Router, Drizzle + Neon, viem + ethers (existing swap code uses ethers), wagmi/Privy, `clanker-sdk@4.2.18`, GeckoTerminal.

**Design doc:** `docs/superpowers/specs/2026-07-23-robinhood-chain-toggle-design.md`

## Global Constraints

- Default chain is **Base (8453)**. Existing tokens and behavior must not regress.
- The X-bot path (`app/api/v1/deploy/route.ts`) stays Base — do not add a chain param there in v1.
- Financial rules: never trust the client. `save-deployment` may accept a client `chainId` but must reject any value not in `SUPPORTED_CHAIN_IDS`; on-chain verification (`verifyClankerRecipients`) stays authoritative.
- Coin/admin pages read a token's OWN `chainId` from its DB row — never the global toggle.
- **Branding scope = minimal:** swap logos + "Base"→"Robinhood" labels + chain badges only. Keep the existing accent color (no Robinhood-green repaint). **Asset provided by the user:** `public/images/robinhood.png` (Task 9 references it via the registry; if absent at build time, `<ChainBadge/>` falls back to the label text so nothing breaks).
- No Claude co-author in commits. `git add` named files only (never `-A`).
- Concrete addresses (verified 2026-07-23), used verbatim in Task 1:

| | Base (8453) | Robinhood (4663) |
|---|---|---|
| RPC | (existing Alchemy/Base) | `https://rpc.mainnet.chain.robinhood.com` (env `ROBINHOOD_RPC_URL`) |
| Explorer | `https://basescan.org` | `https://robinhoodchain.blockscout.com` |
| WETH | `0x4200000000000000000000000000000000000006` | `0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73` |
| Clanker LpLocker (reads reward positions) | `0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496` | `0x290F735F63824BB5836cDe24a35F5103A5B5Bc99` |
| Clanker FeeLocker (claims) | `0xF3622742b1E446D92e45E22923Ef11C2fcD55D68` | `0x88db2340bE5991B2b5Fca2Baee39B5CE048Cd70c` |
| Dynamic-fee hook (poolId) | `0xd60D6b218116cfd801e28f78d011a203d2b068cc` | `0x65efDF8Cce99b53C925DF878Df275Df21cB6E8Cc` |
| Uni v4 PoolManager | (existing) | `0x8366a39cc670b4001a1121b8f6a443a643e40951` |
| Uni v4 Universal Router | `0x6ff5693b99212da76ad316178a184ab56d299b43` | `0x8876789976decbfcbbbe364623c63652db8c0904` |
| Uni v4 Quoter | `0x0d5e0f971ed27fbff6c2837bf31316121532048d` | `0x8dc178efb8111bb0973dd9d722ebeff267c98f94` |
| Uni v4 StateView | `0xa3c0c9b65bad0b08107aa264b0f3db444b867a71` | `0xf3334192d15450cdd385c8b70e03f9a6bd9e673b` |
| Permit2 (canonical) | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| GeckoTerminal slug | `base` | `robinhood` |

---

## File Structure

- **Create:** `lib/chains/registry.ts`, `lib/chains/activeChain.ts`, `lib/chains/__tests__/registry.test.ts`, `app/providers/ChainProvider.tsx`, `components/ChainToggle.tsx`, `components/ChainBadge.tsx`, `hooks/useActiveChainId.ts`, `hooks/useEnsureNetwork.ts`
- **Asset (user-provided):** `public/images/robinhood.png` (Robinhood mark; `public/images/base.png` already exists)
- **Modify:** `app/providers/providers.tsx`, `app/page.tsx`, `app/api/tokens/route.ts`, `components/home/LeaderboardClient.tsx`, `components/home/Card.tsx`, `components/create/CreateSection.tsx`, `lib/launch/clankerConfig.ts`, `lib/launch/clankerDeploy.ts`, `app/api/save-deployment/route.ts`, `lib/server/verifyClankerRecipients.ts`, `components/coin/GeckoTerminal.tsx`, `app/api/cron/refresh-market-data/route.ts`, `app/lib/uniswap/baseSwap.ts`, `components/SwapModel.tsx`, `hooks/useClankerAdmin.ts`, `lib/launch/clankerFees.ts`
- **Retire:** `hooks/useEnsureBaseNetwork.ts` (replaced by `useEnsureNetwork`; keep a thin re-export shim if other callers exist).

---

## Task 1: Chain registry (foundation)

**Files:**
- Create: `lib/chains/registry.ts`, `lib/chains/activeChain.ts`, `lib/chains/__tests__/registry.test.ts`

**Interfaces:**
- Produces: `CHAINS: Record<number, ChainConfig>`, `SUPPORTED_CHAIN_IDS`, `DEFAULT_CHAIN_ID`, `getChain(chainId): ChainConfig` (throws on unsupported), `isSupportedChain(id): boolean`, `CHAIN_BY_KEY: Record<"base"|"robinhood", ChainConfig>`.

- [ ] **Step 1: Write the failing test** — `lib/chains/__tests__/registry.test.ts`

```ts
import { describe, it, expect } from "vitest";
import { getChain, isSupportedChain, DEFAULT_CHAIN_ID, SUPPORTED_CHAIN_IDS } from "../registry";

describe("chain registry", () => {
  it("defaults to Base", () => expect(DEFAULT_CHAIN_ID).toBe(8453));
  it("supports Base and Robinhood only", () =>
    expect([...SUPPORTED_CHAIN_IDS].sort()).toEqual([4663, 8453]));
  it("resolves Robinhood addresses", () => {
    const rh = getChain(4663);
    expect(rh.key).toBe("robinhood");
    expect(rh.weth.toLowerCase()).toBe("0x0bd7d308f8e1639fab988df18a8011f41eacad73");
    expect(rh.feeDynamicHook.toLowerCase()).toBe("0x65efdf8cce99b53c925df878df275df21cb6e8cc");
    expect(rh.geckoTerminalSlug).toBe("robinhood");
  });
  it("carries per-chain branding", () => {
    expect(getChain(8453).logo).toBe("/images/base.png");
    expect(getChain(4663).logo).toBe("/images/robinhood.png");
    expect(getChain(4663).label).toBe("Robinhood");
  });
  it("Base hook differs from Robinhood hook", () =>
    expect(getChain(8453).feeDynamicHook).not.toBe(getChain(4663).feeDynamicHook));
  it("throws on unsupported chain", () => expect(() => getChain(1)).toThrow());
  it("isSupportedChain guards", () => {
    expect(isSupportedChain(4663)).toBe(true);
    expect(isSupportedChain(1)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it, verify it fails** — `npx vitest run lib/chains/__tests__/registry.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement `lib/chains/registry.ts`**

```ts
import { defineChain, type Chain } from "viem";
import { base } from "viem/chains";

export const robinhoodChain: Chain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [process.env.ROBINHOOD_RPC_URL || "https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" } },
});

export interface ChainConfig {
  chainId: number;
  key: "base" | "robinhood";
  label: string;
  logo: string;                      // public asset path — rendered by <ChainBadge/>
  viemChain: Chain;
  rpcUrl: string;
  geckoTerminalSlug: string;
  explorerTxUrl: (h: string) => string;
  explorerTokenUrl: (a: string) => string;
  weth: `0x${string}`;
  clankerLocker: `0x${string}`;      // LpLocker — read reward positions (tokenRewards)
  feeLocker: `0x${string}`;          // per-recipient permissionless claim
  feeDynamicHook: `0x${string}`;     // used by computeV4PoolId
  uniPoolManager: `0x${string}`;
  uniUniversalRouter: `0x${string}`;
  uniQuoter: `0x${string}`;
  uniStateView: `0x${string}`;
  permit2: `0x${string}`;
}

const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;

export const CHAINS: Record<number, ChainConfig> = {
  8453: {
    chainId: 8453, key: "base", label: "Base", logo: "/images/base.png", viemChain: base,
    rpcUrl: process.env.BASE_RPC_URL || (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}` : "https://base.publicnode.com"),
    geckoTerminalSlug: "base",
    explorerTxUrl: (h) => `https://basescan.org/tx/${h}`,
    explorerTokenUrl: (a) => `https://basescan.org/token/${a}`,
    weth: "0x4200000000000000000000000000000000000006",
    clankerLocker: "0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496",
    feeLocker: "0xF3622742b1E446D92e45E22923Ef11C2fcD55D68",
    feeDynamicHook: "0xd60D6b218116cfd801e28f78d011a203d2b068cc",
    uniPoolManager: "0x498581ff718922c3f8e6a244956af099b2652b2b",
    uniUniversalRouter: "0x6ff5693b99212da76ad316178a184ab56d299b43",
    uniQuoter: "0x0d5e0f971ed27fbff6c2837bf31316121532048d",
    uniStateView: "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71",
    permit2: PERMIT2,
  },
  4663: {
    chainId: 4663, key: "robinhood", label: "Robinhood", logo: "/images/robinhood.png", viemChain: robinhoodChain,
    rpcUrl: process.env.ROBINHOOD_RPC_URL || "https://rpc.mainnet.chain.robinhood.com",
    geckoTerminalSlug: "robinhood",
    explorerTxUrl: (h) => `https://robinhoodchain.blockscout.com/tx/${h}`,
    explorerTokenUrl: (a) => `https://robinhoodchain.blockscout.com/token/${a}`,
    weth: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    clankerLocker: "0x290F735F63824BB5836cDe24a35F5103A5B5Bc99",
    feeLocker: "0x88db2340bE5991B2b5Fca2Baee39B5CE048Cd70c",
    feeDynamicHook: "0x65efDF8Cce99b53C925DF878Df275Df21cB6E8Cc",
    uniPoolManager: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
    uniUniversalRouter: "0x8876789976decbfcbbbe364623c63652db8c0904",
    uniQuoter: "0x8dc178efb8111bb0973dd9d722ebeff267c98f94",
    uniStateView: "0xf3334192d15450cdd385c8b70e03f9a6bd9e673b",
    permit2: PERMIT2,
  },
};

export const SUPPORTED_CHAIN_IDS = [8453, 4663] as const;
export const DEFAULT_CHAIN_ID = 8453;
export const CHAIN_BY_KEY = { base: CHAINS[8453], robinhood: CHAINS[4663] } as const;

export function isSupportedChain(id: number): id is 8453 | 4663 {
  return id === 8453 || id === 4663;
}
export function getChain(chainId: number): ChainConfig {
  const c = CHAINS[chainId];
  if (!c) throw new Error(`Unsupported chainId: ${chainId}`);
  return c;
}
```
> NOTE: verify the Base `uniPoolManager` against `app/lib/uniswap/baseSwap.ts` — if the swap code names it, copy that exact value; otherwise use `0x498581ff718922c3f8e6a244956af099b2652b2b` (Uni v4 Base PoolManager).

- [ ] **Step 4: Implement `lib/chains/activeChain.ts`**

```ts
import { getChain, isSupportedChain, DEFAULT_CHAIN_ID, type ChainConfig } from "./registry";

/** Resolve a ChainConfig from a possibly-untrusted value (query param, body). Falls back to Base. */
export function resolveChain(input: unknown): ChainConfig {
  const n = typeof input === "string" ? parseInt(input, 10) : typeof input === "number" ? input : NaN;
  return getChain(isSupportedChain(n) ? n : DEFAULT_CHAIN_ID);
}
export function chainKeyToId(key: string | null | undefined): number {
  return key === "robinhood" ? 4663 : DEFAULT_CHAIN_ID;
}
```

- [ ] **Step 5: Run tests** — `npx vitest run lib/chains/__tests__/registry.test.ts` → PASS.

- [ ] **Step 6: Commit** — `git add lib/chains/registry.ts lib/chains/activeChain.ts lib/chains/__tests__/registry.test.ts && git commit -m "feat(chains): per-chain registry (Base + Robinhood)"`

---

## Task 2: ChainProvider + ChainToggle

**Files:**
- Create: `app/providers/ChainProvider.tsx`, `hooks/useActiveChainId.ts`, `components/ChainToggle.tsx`
- Modify: `app/providers/providers.tsx`

**Interfaces:**
- Consumes: `SUPPORTED_CHAIN_IDS`, `DEFAULT_CHAIN_ID`, `CHAINS` from Task 1.
- Produces: `useActiveChain(): { chainId, chain, setChainId }`.

- [ ] **Step 1: Implement `ChainProvider.tsx`** — context with init order: `?chain=` param → `localStorage("tf.activeChain")` → Base. On change, write both localStorage and update the `?chain=` param (via `history.replaceState`, no navigation). Guard against unsupported values with `isSupportedChain`.

- [ ] **Step 2: Implement `useActiveChainId.ts`** — thin `useActiveChain()` re-export/selector.

- [ ] **Step 3: Mount in `providers.tsx`** — wrap the app subtree (inside `PrivyProvider`, above `ModalProvider`) with `<ChainProvider>`.

- [ ] **Step 4: Implement `components/ChainToggle.tsx`** — a segmented Base | Robinhood control styled with existing theme tokens (match `NavBar` pills). Reads/sets `useActiveChain`. Accessible (role="tablist", keyboard).

- [ ] **Step 5: Manual smoke** — `npm run dev`, confirm toggle flips + persists across reload + `?chain=robinhood` opens in Robinhood mode. (No unit test — pure UI/state; covered by Task 3 behavior.)

- [ ] **Step 6: tsc + Commit** — `npx tsc --noEmit` then `git add app/providers/ChainProvider.tsx hooks/useActiveChainId.ts components/ChainToggle.tsx app/providers/providers.tsx && git commit -m "feat(chains): ChainProvider + ChainToggle (persist + shareable)"`

---

## Task 3: Home-page read filtering

**Files:**
- Modify: `app/page.tsx`, `app/api/tokens/route.ts`, `components/home/LeaderboardClient.tsx`
- Test: `app/api/tokens/__tests__/route.test.ts` (create or extend)

**Interfaces:**
- Consumes: `resolveChain`/`isSupportedChain` (Task 1), `useActiveChain` (Task 2).

- [ ] **Step 1: Write failing test** — `/api/tokens?chainId=4663` returns only rows with `chainId=4663`; no param defaults to Base-only.

```ts
// asserts the drizzle where-clause includes eq(deployedTokens.chainId, 4663)
// (mock db.select().from().where() and assert the filter arg), and that an
// unsupported chainId falls back to 8453.
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** — `app/page.tsx`: read `searchParams.chain` → `chainKeyToId` → add `eq(deployedTokens.chainId, activeId)` to both the leaderboard query and the "our tokens" query `whereClause` (AND with the existing `isAgentToken` clause). Add a Robinhood empty-state ("No tokens launched on Robinhood yet — be the first"). Render `<ChainToggle />` at the top. `/api/tokens/route.ts`: accept `?chainId=`, `resolveChain`, filter. `LeaderboardClient.tsx`: pass active chain through for re-fetch on toggle.

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** — `git add app/page.tsx app/api/tokens/route.ts components/home/LeaderboardClient.tsx app/api/tokens/__tests__/route.test.ts && git commit -m "feat(chains): filter home list by active chain"`

---

## Task 4: Launch targets the active chain

**Files:**
- Create: `hooks/useEnsureNetwork.ts`
- Modify: `hooks/useEnsureBaseNetwork.ts` (shim), `components/create/CreateSection.tsx`, `lib/launch/clankerConfig.ts`, `lib/launch/clankerDeploy.ts`, `app/api/save-deployment/route.ts`
- Test: `lib/launch/__tests__/clankerConfig.test.ts`

**Interfaces:**
- Consumes: `getChain` (Task 1), `useActiveChain` (Task 2).
- Produces: `useEnsureNetwork(chainId)` → ensures wallet on that chain (switch/add via registry params).

- [ ] **Step 1: Write failing test** — building the Clanker config for `chainId=4663` sets `chainId: 4663`, and `clankerDeploy` builds its viem clients from `getChain(4663).viemChain`/`rpcUrl`. Assert `clankerConfig` no longer hardcodes 8453.

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement**
  - `useEnsureNetwork.ts`: generalize `useEnsureBaseNetwork` to take a target `chainId`, reading name/rpc/explorer from `getChain`. `useEnsureBaseNetwork.ts` becomes `useEnsureNetwork(8453)` re-export.
  - `clankerConfig.ts`: replace `BASE_CHAIN_ID` constant usage with a `chainId` parameter (default 8453); set `chainId` in the built config. The SDK selects contract addresses from the client's chain, so no address hardcoding needed here.
  - `clankerDeploy.ts`: accept `chainId`; build `publicClient`/`walletClient` transports from `getChain(chainId).rpcUrl` + `viemChain`.
  - `CreateSection.tsx`: read `useActiveChain().chainId`; pass to config/deploy; call `useEnsureNetwork(activeChainId)` before deploy; show "Launching on {label}".
  - `save-deployment/route.ts`: read `chainId` from the request body, validate with `isSupportedChain` (else 400), persist to `deployedTokens.chainId`. Keep `verifyClankerRecipients` authoritative (Task 5 makes it chain-aware).

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** — `git add hooks/useEnsureNetwork.ts hooks/useEnsureBaseNetwork.ts components/create/CreateSection.tsx lib/launch/clankerConfig.ts lib/launch/clankerDeploy.ts app/api/save-deployment/route.ts lib/launch/__tests__/clankerConfig.test.ts && git commit -m "feat(chains): launch on the active chain + wallet network switch"`

---

## Task 5: poolId + startingMarketCap chain-aware (CRITICAL for charts)

**Files:**
- Modify: `lib/server/verifyClankerRecipients.ts`
- Test: `lib/server/__tests__/verifyClankerRecipients.test.ts` (create/extend)

- [ ] **Step 1: Write failing test** — `computeV4PoolId` with the Robinhood hook (`0x65efDF8C…`) + Robinhood WETH produces a poolId that differs from the Base computation for the same token, and `readClankerPoolId`/`readStartingMarketCapEth` accept a `chainId` and read `getChain(chainId).uniStateView` / `feeDynamicHook`.

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** — thread `chainId` through `verifyClankerRecipients`, `computeV4PoolId` (hook + WETH from `getChain`), `readClankerPoolId`, `readStartingMarketCapEth` (StateView + RPC from `getChain`), and `readClankerRecipients` (LpLocker from `getChain`). Build the public client from `getChain(chainId).rpcUrl`. The Base hook is currently hardcoded — replace with the registry value.

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** — `git add lib/server/verifyClankerRecipients.ts lib/server/__tests__/verifyClankerRecipients.test.ts && git commit -m "feat(chains): poolId + starting mcap read per chain (fixes Robinhood charts)"`

---

## Task 6: Charts + market-data cron chain-aware

**Files:**
- Modify: `components/coin/GeckoTerminal.tsx`, `app/api/cron/refresh-market-data/route.ts`
- Test: extend the cron's test if present; else a small unit test on the per-chain grouping helper.

- [ ] **Step 1: `GeckoTerminal.tsx`** — add `4663: "robinhood"` to `networkMap` (already `chainId`-driven; the coin page passes the token's `chainId`).

- [ ] **Step 2: `refresh-market-data/route.ts`** — group the token batch by `chainId`; for each group call GeckoTerminal `networks/${getChain(chainId).geckoTerminalSlug}/tokens/multi/...`. Replace the hardcoded `"base"` slug and the DexScreener `pair.chainId !== "base"` guard with a per-chain slug check (GeckoTerminal primary covers both; DexScreener fallback only where its slug matches).

- [ ] **Step 3: Run cron test + tsc → PASS.**

- [ ] **Step 4: Commit** — `git add components/coin/GeckoTerminal.tsx app/api/cron/refresh-market-data/route.ts && git commit -m "feat(chains): charts + market-data per chain (Robinhood via GeckoTerminal)"`

---

## Task 7: Trading chain-aware

**Files:**
- Modify: `app/lib/uniswap/baseSwap.ts` (+`executeSwap.ts` if it hardcodes addresses), `components/SwapModel.tsx`
- Test: `app/lib/uniswap/__tests__/swap.test.ts`

- [ ] **Step 1: Write failing test** — the swap builder, given `chainId=4663`, uses Robinhood Quoter/StateView/UniversalRouter/WETH from the registry (assert the addresses it reads).

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** — replace the module-level `QUOTER/STATE_VIEW/UNIVERSAL_ROUTER/WETH/BASE_CHAIN_ID` constants with lookups from `getChain(chainId)`. Thread `chainId` (the token's own `chainId`) through the swap functions and the `network.chainId !== BASE_CHAIN_ID` guard → compare against the token's chain. `SwapModel.tsx`: use the token's `chainId`, prompt `useEnsureNetwork(token.chainId)` before swapping, and quote against that chain.

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** — `git add app/lib/uniswap/baseSwap.ts components/SwapModel.tsx app/lib/uniswap/__tests__/swap.test.ts && git commit -m "feat(chains): trade on the token's chain (Base + Robinhood)"`

---

## Task 8: Admin / fee claims chain-aware

**Files:**
- Modify: `hooks/useClankerAdmin.ts`, `lib/launch/clankerFees.ts`
- Test: extend `lib/launch/__tests__/clankerFees.test.ts`

- [ ] **Step 1: Write failing test** — `clankerFees` claim helpers resolve `feeLocker` + Multicall3 for the token's `chainId` from the registry.

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** — `useClankerAdmin(tokenAddress, isClanker, chainId)`: build clients + FeeLocker/LpLocker from `getChain(chainId)`. `clankerFees.ts`: `claimAllClankerRecipients` reads `feeLocker` per chain (Multicall3 is canonical `0xcA11bde05977b3631167028862bE2a173976CA11` on both). The coin/admin page passes the token's `chainId`.

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** — `git add hooks/useClankerAdmin.ts lib/launch/clankerFees.ts lib/launch/__tests__/clankerFees.test.ts && git commit -m "feat(chains): admin fee claims per chain"`

---

## Task 9: Chain-aware branding — logos + labels + explorer links

Goal: everywhere the app currently shows Base's logo / "Base" / `#0052FF` blue, it shows
the relevant chain's logo + label instead, driven by the registry. Minimal scope: no
accent repaint. `public/images/robinhood.png` is supplied by the user.

**Files:**
- Create: `components/ChainBadge.tsx`
- Modify: `components/home/Card.tsx`, `components/profile/TokenCard.tsx`, `components/coin/CoinDetailsPage.tsx`, `components/admin/AdminPageClient.tsx`, `components/ChainToggle.tsx`

- [ ] **Step 1: Implement `components/ChainBadge.tsx`** — `<ChainBadge chainId size? withLabel? />`. Reads `getChain(chainId)`; renders `<img src={chain.logo}>` with the label as `alt` + optional text. On image error (asset missing), fall back to showing `chain.label` text only. This single component replaces every ad-hoc Base logo.

```tsx
import { getChain } from "@/lib/chains/registry";
export function ChainBadge({ chainId, withLabel = false, size = 16 }:
  { chainId: number; withLabel?: boolean; size?: number }) {
  const c = getChain(chainId);
  return (
    <span className="inline-flex items-center gap-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={c.logo} alt={c.label} width={size} height={size}
        className="rounded-full object-contain"
        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
      {withLabel && <span className="font-medium">{c.label}</span>}
    </span>
  );
}
```

- [ ] **Step 2: Replace Base branding at each call site**
  - `AdminPageClient.tsx` — replace the inline Base SVG + hardcoded `<span>Base</span>` (the "Card 2: Contract / Base Info" block, ~lines 316-355) with `<ChainBadge chainId={tokenData.chainId} withLabel />`.
  - `Card.tsx`, `TokenCard.tsx`, `CoinDetailsPage.tsx` — replace `public/images/base.png` / `Base_square_blue.png` references and any "Base" text with `<ChainBadge chainId={token.chainId} .../>`.
  - `ChainToggle.tsx` — render each option as `<ChainBadge chainId=.. withLabel />` so the toggle itself shows both chains' logos.

- [ ] **Step 3: Explorer links** — replace hardcoded `basescan.org/token/…` with `getChain(token.chainId).explorerTokenUrl(addr)` at each site (Card, CoinDetailsPage, AdminPageClient).

- [ ] **Step 4: tsc + lint + Commit** — `git add components/ChainBadge.tsx components/home/Card.tsx components/profile/TokenCard.tsx components/coin/CoinDetailsPage.tsx components/admin/AdminPageClient.tsx components/ChainToggle.tsx && git commit -m "feat(chains): chain-aware logos, labels, and explorer links"`

---

## Final verification (before shipping)

- [ ] `npx tsc --noEmit` clean.
- [ ] `npx vitest run __tests__ lib/chains --exclude '**/.claude/**' --exclude '**/node_modules/**'` green.
- [ ] Manual on-chain: launch ONE real Robinhood token from the UI (toggle → Robinhood → wallet switches to 4663 → deploy). Verify split 50/40/10, dynamic hook `0x65efDF8C…`, poolId persisted, chart renders, mcap populates, trade works, admin claim works.
- [ ] Regression: Base launch/list/trade/admin unchanged; default view is Base.
- [ ] `codex review` on the full diff (per repo CLAUDE.md); resolve P0/P1.

## Self-review notes
- **Spec coverage:** registry (§3) → T1; provider/toggle (§4a) → T2; read filter (§4b) → T3; launch (§4c) → T4/T5; charts+data (§4e) → T6; trade (§4d) → T7; admin (§4f) → T8; chain-aware branding (logos/labels/badges/explorer) → T9. All covered.
- **Branding:** minimal per user decision — `<ChainBadge>` swaps logos + labels + explorer links, no accent repaint; `public/images/robinhood.png` supplied by the user, with a text fallback if absent.
- **Type consistency:** `getChain`/`ChainConfig` field names are used identically across T4–T9.
- **Open item:** confirm Base `uniPoolManager` value against existing swap code during T1 (noted inline).
