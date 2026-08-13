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
       * Which currency the pool quotes against. "native-eth" means the pool's
       * counterparty is address(0), not the chain's WETH — Robinhood's v4 pools
       * are native-quoted, and assuming WETH there both mis-orders the price
       * calculation and builds a bridge key for a pool that does not exist.
       */
      quote: "weth" | "native-eth";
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
}

export const WETH_BASE = "0x4200000000000000000000000000000000000006";
export const WETH_ARBITRUM = "0x82af49447d8a07e3bd95bd0d56f35241523fbab1";
export const WETH_ROBINHOOD = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";

/**
 * Robinhood Chain tokenized equities. These are the ONLY non-WETH numeraires,
 * and they are admissible ONLY on chain 4663 — Base and Arbitrum stay WETH-only.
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

/** Shared bridge key shape for all three (native-ETH quoted, 5%, spacing 1000). */
const EQUITY_BRIDGE = Object.freeze({
  fee: 50000,
  tickSpacing: 1000,
  hooks: "0x0000000000000000000000000000000000000000",
} as const);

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
