/**
 * The numeraire allow-list — which ERC20 a launch may be paired against.
 *
 * WHY AN ALLOW-LIST AND NOT A FREE ADDRESS FIELD
 * ----------------------------------------------
 * The numeraire is load-bearing well past the launch transaction: it decides the
 * Uniswap v4 pool key (and therefore the derived pool id and the swap encoding),
 * which token Clanker's fee-conversion locker accrues fees in, and the unit every
 * displayed USD number is computed from. A hostile pair (fee-on-transfer,
 * rebasing, pausable, blacklisting) breaks curve maths, fee accounting and
 * migration; a merely *illiquid* pair breaks the buy button, because a buyer
 * paying ETH has to route ETH -> numeraire -> token and there must be a venue
 * deep enough to carry that hop.
 *
 * Neither property is checkable from an address at request time, so admission is
 * an explicit, reviewed, server-side decision. `save-deployment` accepted
 * `body.pairedToken` verbatim before this module existed (on-chain verification
 * there is disabled), which let a client choose the pool its coin was recorded
 * against. This is the gate that closes that.
 *
 * This is a registry, not a heuristic: entries carry the metadata downstream
 * maths needs (decimals, price source) instead of callers special-casing symbols.
 * Adding an entry is a code change so it goes through review — that is the point.
 */

/** How to value one whole unit of a numeraire in USD. */
export type PriceSource =
  /** The chain's WETH: one unit is one ETH, priced by the existing ETH/USD feed. */
  | { kind: "native-eth" }
  /**
   * Priced through a Uniswap v4 pool against WETH, then through ETH/USD.
   * Read as a TWAP, never spot: a thin numeraire's spot price is cheap to move,
   * and this number feeds launch parameters as well as display.
   */
  | {
      kind: "v4-twap";
      poolId: `0x${string}`;
      /**
       * Which currency the pool quotes against.
       *   - "native-eth": counterparty is address(0), not WETH (Robinhood's v4 pools).
       *   - "weth": counterparty is the chain's WETH (18-dp).
       *   - "usdc": counterparty is the chain's USDC (6-dp). Used on Base, where a
       *     tokenized stock's only hookless v4 liquidity is quoted in USDC, not ETH.
       *     The reader must take the quote token's REAL decimals (6), not assume 18.
       * Assuming the wrong counterparty both mis-orders the price calculation and
       * builds a bridge key for a pool that does not exist.
       */
      quote: "weth" | "native-eth" | "usdc";
      /** The bridge pool's remaining key fields, so route + price agree by construction. */
      bridge: { fee: number; tickSpacing: number; hooks: string };
    }
  /** A fiat-pegged stablecoin — a constant, no feed required. */
  | { kind: "fiat-peg"; usd: number };

export type NumeraireStatus =
  /** Deep, battle-tested, safe to offer by default. */
  | "live"
  /** Admissible but newer or thinner than the default. */
  | "experimental";

export interface Numeraire {
  /** Always lower-cased: this is compared against DB columns and event args. */
  address: string;
  symbol: string;
  /** Drives every raw-amount conversion. Wrong decimals = silently wrong money. */
  decimals: number;
  chainId: number;
  status: NumeraireStatus;
  priceSource: PriceSource;
  /**
   * A declared fiat peg, for numeraires that have one.
   *
   * This is NOT the price source — USDG is still priced through its pool. It is
   * an INDEPENDENT reference the TWAP can be checked against, and USDG is the
   * only entry that has one. For NVDA/TSLA/COIN the pool is the only thing we
   * know, so a manipulated or stale read is undetectable and silently sets the
   * starting tick of a real, unrecoverable pool. A stablecoin whose TWAP
   * disagrees with its peg by more than `toleranceBps` is evidence the READ is
   * wrong, not that the price moved, so `numeraireEthPerUnit` refuses it.
   */
  peg?: { usd: number; toleranceBps: number };
  /**
   * How the market-data cron should derive this numeraire's USD for a coin paired
   * against it. Defaults to "dex" (trust DexScreener/GeckoTerminal). "twap-usd"
   * tells the cron to fall back to the on-chain TWAP USD when the aggregator
   * cannot value a pool quoted in this asset — a Base stock quote returns $0 from
   * DexScreener, which would otherwise zero out every price/mcap/volume screen.
   */
  display?: "dex" | "twap-usd";
}

export const WETH_BASE = "0x4200000000000000000000000000000000000006";
export const WETH_ARBITRUM = "0x82af49447d8a07e3bd95bd0d56f35241523fbab1";
export const WETH_ROBINHOOD = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";

/**
 * USDC — the quote asset for USDC-quoted numeraires (Base tokenized stocks, whose
 * only hookless Uniswap v4 liquidity is a stock/USDC pool). 6 decimals.
 */
export const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
export const USDC_DECIMALS = 6;
const USDC_BY_CHAIN: Readonly<Record<number, string>> = Object.freeze({ 8453: USDC_BASE });

/** The chain's USDC address (lower-cased), or null where USDC-quoting isn't set up. */
export function usdcAddressFor(chainId: number): string | null {
  return USDC_BY_CHAIN[chainId] ?? null;
}

/**
 * The hookless native-ETH/USDC v4 pool that on-ramps a buyer's ETH into USDC for a
 * USDC-quoted numeraire (ETH→USDC→stock→coin) and off-ramps it on sell. Verified on
 * Base: currency0 = native ETH (address(0)), currency1 = USDC, fee 3000 (0.3%),
 * tickSpacing 60, NO hook, ~$6.7M reserve. The id was re-derived from the key and
 * matched — a wrong param fails closed in `ethUsdcOnRampPoolKey`, never routes blind.
 */
export const ETH_USDC_ONRAMP_BY_CHAIN: Readonly<
  Record<number, { poolId: `0x${string}`; fee: number; tickSpacing: number; hooks: string }>
> = Object.freeze({
  8453: Object.freeze({
    poolId: "0xe070797535b13431808f8fc81fdbe7b41362960ed0b55bc2b6117c49c51b7eb9",
    fee: 3000,
    tickSpacing: 60,
    hooks: "0x0000000000000000000000000000000000000000",
  }),
});

/** The ETH/USDC on-ramp pool parameters for a chain, or null if none configured. */
export function ethUsdcOnRampFor(chainId: number) {
  return ETH_USDC_ONRAMP_BY_CHAIN[chainId] ?? null;
}

/**
 * Robinhood Chain tokenized equities. Along with USDG below, these are the only
 * non-WETH numeraires, and they are admissible ONLY on chain 4663 — Base and
 * Arbitrum stay WETH-only.
 *
 * Chosen because aggregators treat them as base assets (GeckoTerminal prices them
 * and indexes pools where they are the quote), which is what makes a coin paired
 * against them discoverable and routable. All three are 18 decimals and share the
 * beacon 0xe10b6f6b275de231345c20d14ab812db62151b00.
 */
export const NVDA_ROBINHOOD = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
export const TSLA_ROBINHOOD = "0x322f0929c4625ed5bad873c95208d54e1c003b2d";
export const COIN_ROBINHOOD = "0x6330d8c3178a418788df01a47479c0ce7ccf450b";

/**
 * USDG — Paxos's Global Dollar on Robinhood Chain. The chain's deepest asset
 * and the quote side of most of its DEX volume.
 *
 * SIX DECIMALS. Every other numeraire here is 18, and the difference is not
 * cosmetic: declaring USDG as 18 produces launch tick -155000 instead of
 * -431200, a ~10^12x mispricing that is spacing-aligned, inside Uniswap's tick
 * range, and completely silent. That is the failure documented at the top of
 * numeraireTick.ts, and it is why `clankerConfig` gates on a VERIFIED set of
 * decimal widths rather than trusting the field.
 *
 * Verified on chain 4663 (eth_chainId 0x1237): name() "Global Dollar",
 * symbol() "USDG", decimals() 6, totalSupply() 366,379,351.381056.
 * Cross-checked against CoinGecko's detail_platforms for `global-dollar`,
 * which maps robinhood -> this address at 6 decimals.
 *
 * ISSUER RISK, accepted deliberately: an ERC-1967 UUPS proxy
 * (implementation 0x68184c449e1a8f34fa18d289737129fd27b66f8f, owner
 * 0xcfa0388f5ddf905fdc08c45c716c15dc10a14c6f) with a live `paused()` and a
 * Paxos per-account `isFrozen(address)`. Both read false as of 2026-08-19.
 * Same class as the equities' beacon proxies, different issuer, and it adds a
 * per-account freeze the equities do not have. Production wants monitoring on
 * `paused()`, `isFrozen()` and `implementation()`.
 */
export const USDG_ROBINHOOD = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";

/**
 * Their Uniswap v4 bridge pools, all quoted in NATIVE ETH with fee 50000 and
 * tickSpacing 1000 and no hook. Verified by deriving the pool id from the key and
 * matching it against the pool GeckoTerminal reports.
 */
export const NVDA_ETH_POOL_ID =
  "0xaa8039d8e39d2bbcae23762e71f5a12162875a61848f0d96914c827f61877ef6" as const;
export const TSLA_ETH_POOL_ID =
  "0xb2a6d67bf3fc511d11cac788a531655f5a7b60cd31c8ff386f0476121741e751" as const;
export const COIN_ETH_POOL_ID =
  "0xa31885709b0962366fee1e182ef1fbc81f39c150d8694965fdca2f4cd13ccc26" as const;

/**
 * USDG's ETH bridge. Native-ETH quoted like the equities', but its own fee and
 * spacing: 460 (0.046%) / 9, no hook. ~$2.17M reserve, roughly 7x the NVDA
 * bridge and the deepest hookless USDG/ETH pool on the chain.
 *
 * Recovered from the PoolManager (0x8366a39c...) `Initialize` event and
 * confirmed by re-deriving the id from the key. A brute force over 408 plain
 * fee/spacing combinations missed it, because the real fee is 460 and the real
 * spacing is 9 — which is exactly why the key is recorded here rather than
 * guessed at call time.
 *
 * Deliberately NOT the higher-volume 0x30dac716... pool ($21.7M/day): that one
 * runs a hook (0x42554fa5...), and routing buyer funds through an unreviewed
 * hook is a bigger risk than the depth is worth. Revisit as its own ticket.
 */
export const USDG_ETH_POOL_ID =
  "0x54f7883914619af9105355bf83ed678bcf9f63560218ac61c9963b9503d0ba32" as const;

/** Shared bridge key shape for all three (native-ETH quoted, 5%, spacing 1000). */
const EQUITY_BRIDGE = Object.freeze({
  fee: 50000,
  tickSpacing: 1000,
  hooks: "0x0000000000000000000000000000000000000000",
} as const);

/**
 * Coinbase's tokenized NVIDIA stock on Base. EIGHT DECIMALS (not 18/6) — verified
 * on chain 8453: name() "NVIDIA Corporation", symbol() "NVDAc", decimals() 8, and
 * an 8-dp Clanker deploy was fork-verified against real Base state. An unusual
 * non-standard construct (codesize reads as 1) that responds to ERC-20 calls and
 * trades permissionlessly — the pool below did 10 buys / 48 sells / ~$15.6K in 24h.
 *
 * Base's tokenized-stock liquidity is quoted in USDC, not ETH, so this is priced
 * AND bridged through a stock/USDC pool.
 *
 * ISSUER RISK: no owner()/paused() (unlike the Robinhood beacon equities), but it
 * is a compliance-issued asset. A Basescan source review of its transfer logic is
 * REQUIRED before flipping status to "live".
 */
export const NVDAC_BASE = "0xb20000000000000000000078ee7ce2fe4908108c";

/**
 * NVDAc's Uniswap v4 price/bridge pool: HOOKLESS NVDAc/USDC, fee 9900 (0.99%),
 * tickSpacing 99. Recovered from the PoolManager Initialize event and re-derived
 * from the key (matches). ~$139K reserve — the deepest hookless v4 pool for NVDAc.
 * The deeper NVDAc/ETH pool runs an unreviewed hook and is rejected, same policy
 * as USDG's alternative pool above.
 */
export const NVDAC_USDC_POOL_ID =
  "0xb21769526e3a0814752628ec6c6e08efc883a025a18c64ee3ad376aa67728a18" as const;

/**
 * MINI — the platform's OWN token (minidev), as a launch numeraire. 18 decimals,
 * a standard full-bytecode ERC-20. Pairing a coin against MINI routes buy pressure
 * through MINI, which is accretive to the platform token.
 *
 * Priced AND bridged through MINI's Uniswap v4 MINI/WETH pool — a DYNAMIC-FEE,
 * HOOKED Clanker pool (hook ClankerHookDynamicFeeV2), not the hookless pools the
 * stock numeraires use. That is acceptable here because this is the exact pool the
 * buyback already swaps WETH→MINI through in production (lib/services/buybackService.ts),
 * with the same no-referrer hookData — so routing buyer funds through it is proven,
 * not inferred. The pool key {sorted(WETH,MINI), fee 0x800000, tickSpacing 200,
 * hook 0xd60D…} hashes to the pool id below (verified on-chain).
 *
 * MINI was previously removed from the allow-list after a WETH-calibrated tick
 * mispriced a MINI launch ~1.4 billion× (see numeraireTick.test.ts). That class of
 * bug is now fixed by `repriceForNumeraire`, which prices the start tick from MINI's
 * real ETH-per-unit (~1 WETH : 1.45B MINI) via the pool below. Kept EXPERIMENTAL
 * (hidden from the live picker; admitted by the server gate) pending a canary.
 */
export const MINI_BASE = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
export const MINI_WETH_POOL_ID =
  "0xfed529a05983c16caaa2337cd9304997f76fba3e525a4af38c77deb30ac9574d" as const;
/** ClankerHookDynamicFeeV2 — the hook on the MINI/WETH pool (and every Base coin pool). */
const CLANKER_DYNAMIC_HOOK_BASE = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";
/** Uniswap v4 dynamic-fee flag — MINI's pool is hook-controlled, like the coin pools. */
const DYNAMIC_FEE_FLAG = 0x800000;

const REGISTRY: Readonly<Record<number, readonly Numeraire[]>> = Object.freeze({
  // ── Base ────────────────────────────────────────────────────────────────
  8453: Object.freeze([
    Object.freeze({
      address: WETH_BASE,
      symbol: "WETH",
      decimals: 18,
      chainId: 8453,
      status: "live",
      priceSource: { kind: "native-eth" },
    } as const),
    /**
     * NVDAc — LIVE. Base's first tokenized-stock numeraire, shown in the
     * create-form picker. Promoted from experimental after a mainnet canary
     * (launch → buy → sell → claim → chart, all verified) and a fee-sweep path
     * that converts NVDAc-denominated fees back to WETH for the buyback.
     *
     * CAVEAT (deliberate): NVDAc's on-chain code is a single non-standard byte
     * (0xef) — a system/issuer-controlled construct that cannot be audited by
     * source review. It trades with real liquidity and standard ERC-20 semantics,
     * but launching against it is an issuer-trust decision (pause/seize/re-mint
     * risk lives with the issuer). Kept behind `assertAllowedNumeraire` so only
     * this reviewed entry is ever admitted. No `peg`: an equity floats.
     * `display: "twap-usd"` because DexScreener cannot value a stock-quoted pool
     * in USD (see the market-data cron).
     */
    Object.freeze({
      address: NVDAC_BASE,
      symbol: "NVDAc",
      decimals: 8,
      chainId: 8453,
      status: "live",
      priceSource: {
        kind: "v4-twap",
        poolId: NVDAC_USDC_POOL_ID,
        quote: "usdc",
        bridge: { fee: 9900, tickSpacing: 99, hooks: "0x0000000000000000000000000000000000000000" },
      },
      display: "twap-usd",
    } as const),
    // MINI — the platform's own token. LIVE, shown in the create-form picker.
    // Promoted from experimental after a mainnet canary (launch → buy → sell →
    // claim → chart, all verified on-chain). WETH-quoted bridge (unlike the
    // USDC-quoted stocks), so buys route ETH→WETH→MINI→coin and sells the reverse
    // — the 2-hop pattern, verified against a real MINI-paired pool. Fees accrue
    // in MINI and are excluded from the buyback drain (it's the buyback target).
    // display:"twap-usd" so the coin's USD is derived on-chain (coin-in-MINI ×
    // MINI-USD) rather than trusting a DEX aggregator to price a thin coin/MINI pool.
    Object.freeze({
      address: MINI_BASE,
      symbol: "MINI",
      decimals: 18,
      chainId: 8453,
      status: "live",
      priceSource: {
        kind: "v4-twap",
        poolId: MINI_WETH_POOL_ID,
        quote: "weth",
        bridge: { fee: DYNAMIC_FEE_FLAG, tickSpacing: 200, hooks: CLANKER_DYNAMIC_HOOK_BASE },
      },
      display: "twap-usd",
    } as const),
  ]),

  // ── Robinhood Chain ─────────────────────────────────────────────────────
  4663: Object.freeze([
    Object.freeze({
      address: WETH_ROBINHOOD,
      symbol: "WETH",
      decimals: 18,
      chainId: 4663,
      status: "live",
      priceSource: { kind: "native-eth" },
    } as const),
    /**
     * The three tokenized equities. Each is priced AND bridged through the same
     * native-ETH v4 pool, so the price the launch tick is computed from and the
     * pool a buyer actually routes through cannot disagree.
     *
     * All are beacon proxies on 0xe10b6f6b…1b00 with a live `paused()`: the
     * issuer can swap the implementation for all of them at once and halt
     * transfers. Accepted deliberately; production wants monitoring on
     * `paused()` and the beacon's `implementation()`.
     */
    Object.freeze({
      address: NVDA_ROBINHOOD,
      symbol: "NVDA",
      decimals: 18,
      chainId: 4663,
      status: "live",
      // Bridge depth ~$305K — the deepest of the three.
      priceSource: {
        kind: "v4-twap",
        poolId: NVDA_ETH_POOL_ID,
        quote: "native-eth",
        bridge: EQUITY_BRIDGE,
      },
    } as const),
    Object.freeze({
      address: TSLA_ROBINHOOD,
      symbol: "TSLA",
      decimals: 18,
      chainId: 4663,
      status: "live",
      // Bridge depth ~$165K.
      priceSource: {
        kind: "v4-twap",
        poolId: TSLA_ETH_POOL_ID,
        quote: "native-eth",
        bridge: EQUITY_BRIDGE,
      },
    } as const),
    Object.freeze({
      address: COIN_ROBINHOOD,
      symbol: "COIN",
      decimals: 18,
      chainId: 4663,
      status: "live",
      // Bridge depth ~$68K — the thinnest of the three, so buys through it carry
      // the most price impact. Chosen over MU, whose ETH bridge was only ~$14.5K.
      priceSource: {
        kind: "v4-twap",
        poolId: COIN_ETH_POOL_ID,
        quote: "native-eth",
        bridge: EQUITY_BRIDGE,
      },
    } as const),
    /**
     * USDG. Priced and bridged through the SAME pool as everything else here,
     * so the price the launch tick is computed from and the pool a buyer
     * actually routes through cannot disagree.
     *
     * `fiat-peg` would be the obvious PriceSource for a dollar stablecoin and
     * is WRONG: `bridgePoolKeyFor` returns null for anything that is not
     * v4-twap, so a fiat-peg USDG coin would price perfectly and be unbuyable
     * with ETH. The peg lives in `peg` instead, where it bounds the TWAP.
     *
     * Launch behaviour verified on an anvil fork of Robinhood mainnet at block
     * 40310472: six Clanker deploys, both address orderings, opening at $18,800
     * against a $18,858 target (-0.31% — tighter than NVDA's -0.60%). A 0.1 ETH
     * buy through the bridge lost 0.023% to slippage.
     */
    Object.freeze({
      address: USDG_ROBINHOOD,
      symbol: "USDG",
      decimals: 6,
      chainId: 4663,
      status: "live",
      priceSource: {
        kind: "v4-twap",
        poolId: USDG_ETH_POOL_ID,
        quote: "native-eth",
        // NOT EQUITY_BRIDGE: USDG's pool is 460/9, the equities' is 50000/1000.
        // Reusing theirs would hash to a pool that does not exist.
        bridge: Object.freeze({
          fee: 460,
          tickSpacing: 9,
          hooks: "0x0000000000000000000000000000000000000000",
        } as const),
      },
      // +/-10%. Ordinary peg noise is tens of bps; this catches a broken read.
      peg: Object.freeze({ usd: 1, toleranceBps: 1000 } as const),
    } as const),
  ]),

  // ── Arbitrum ────────────────────────────────────────────────────────────
  42161: Object.freeze([
    Object.freeze({
      address: WETH_ARBITRUM,
      symbol: "WETH",
      decimals: 18,
      chainId: 42161,
      status: "live",
      priceSource: { kind: "native-eth" },
    } as const),
  ]),
});

/** Strict 20-byte hex. Anything else is not an address, whatever it claims to be. */
function normaliseAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^0[xX][0-9a-fA-F]{40}$/.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/** Every numeraire admissible on `chainId`. Safe to mutate — it's a fresh array. */
export function listNumeraires(chainId: number): Numeraire[] {
  return [...(REGISTRY[chainId] ?? [])];
}

/**
 * Only the `status: "live"` numeraires on `chainId` — what the create-form picker
 * offers. An "experimental" entry is admitted by `assertAllowedNumeraire` (so a
 * server-forced or feature-flagged launch can exercise it) but is hidden here
 * until it has passed the full SUPPORTED checklist on mainnet.
 */
export function listLiveNumeraires(chainId: number): Numeraire[] {
  return (REGISTRY[chainId] ?? []).filter((n) => n.status === "live");
}

/**
 * The allow-list entry for `address` on `chainId`, or null if it is not
 * admitted. Accepts any casing; rejects malformed input without throwing.
 */
export function getNumeraire(chainId: number, address: unknown): Numeraire | null {
  const wanted = normaliseAddress(address);
  if (!wanted) return null;
  return (REGISTRY[chainId] ?? []).find((n) => n.address === wanted) ?? null;
}

/** Whether `address` may be used as the numeraire on `chainId`. */
export function isAllowedNumeraire(chainId: number, address: unknown): boolean {
  return getNumeraire(chainId, address) !== null;
}

/**
 * The numeraire used when a caller does not choose one. Always that chain's
 * WETH, so every existing launch path keeps its current behaviour untouched.
 */
export function defaultNumeraire(chainId: number): Numeraire {
  const weth = (REGISTRY[chainId] ?? []).find((n) => n.symbol === "WETH");
  if (!weth) {
    throw new Error(`No default numeraire configured for chain ${chainId}`);
  }
  return weth;
}

/**
 * The server-side gate. Returns the entry, or throws naming the offending token
 * so the caller can turn it into an actionable 400.
 *
 * Call this on every path that persists or acts on a client-supplied numeraire.
 * A client-side check is a UX hint and proves nothing.
 */
export function assertAllowedNumeraire(chainId: number, address: unknown): Numeraire {
  const entry = getNumeraire(chainId, address);
  if (!entry) {
    const shown = typeof address === "string" && address.trim() ? address.trim() : String(address);
    throw new Error(
      `Numeraire ${shown} is not allow-listed on chain ${chainId}. ` +
        `Allowed: ${listNumeraires(chainId).map((n) => `${n.symbol} (${n.address})`).join(", ") || "none"}`,
    );
  }
  return entry;
}
