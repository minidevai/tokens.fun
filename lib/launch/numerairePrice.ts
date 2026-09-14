/**
 * Pricing for the non-token ("numeraire") side of a launch pool.
 *
 * WHY THIS EXISTS
 * ---------------
 * Every USD figure we display for a launched coin used to assume the other side
 * of its pool was WETH: 18 decimals, worth one ETH. Both halves of that
 * assumption are wrong the moment a coin is paired against anything else. With
 * a numeraire priced far from ETH, the ETH assumption alone misstates that side of
 * fee revenue by ~1.4 BILLION times, and it does so silently — no error, just a
 * wrong number on a money screen.
 *
 * So valuation is driven off the registry entry (`lib/launch/numeraires.ts`),
 * which carries the numeraire's real `decimals` and its `priceSource`.
 *
 * FAIL CLOSED
 * -----------
 * If a numeraire's price cannot be established, every function here returns
 * null. Nothing in this module ever falls back to the ETH price, and nothing
 * substitutes 0 for "unknown". Callers must propagate the null (show "—",
 * skip the write) rather than persist or display a corrupted number. This
 * mirrors the existing rule in `refreshDopplerFeeRevenue`, which skips the whole
 * refresh when the ETH price is missing rather than write WETH-less revenue.
 *
 * TWAP, NOT SPOT
 * --------------
 * A thin numeraire's spot price is cheap to move: COIN has ~$68K of active-tick
 * liquidity, so a single swap can dislocate slot0 for one block. Because this
 * number feeds displayed USD figures (and persisted revenue), the v4 price is
 * read as a time-weighted average over several historical blocks and aggregated
 * in log space (geometric mean = the average tick, which is exactly what a
 * Uniswap TWAP is). A single-block spike is damped by 1/N in log space instead
 * of moving the answer 1:1.
 *
 * COST (metered external service)
 * -------------------------------
 * A v4-twap quote costs TWAP_SAMPLE_COUNT (6) archive `eth_call`s plus one
 * `eth_blockNumber`, and only on a cache miss. With QUOTE_CACHE_TTL_MS = 5min
 * that is at most 12 refreshes/hour/numeraire => 288/day => ~2,016 RPC calls/day
 * per process (~55K Alchemy CU/day, ~1.7M CU/month — inside the free 100M CU
 * tier at $0/day). WETH costs ZERO calls: `native-eth` never touches the reader.
 */

import { createPublicClient, http, type Hex } from "viem";

import { getChain } from "@/lib/chains/registry";
import { getEthPriceUsd } from "@/lib/launch/ethPriceUsd";
import {
  usdcAddressFor,
  USDC_DECIMALS,
  type Numeraire,
} from "@/lib/launch/numeraires";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * The token a v4-twap numeraire is priced against — address + REAL decimals.
 *   - native-eth: address(0), 18-dp
 *   - weth: the chain's WETH, 18-dp
 *   - usdc: the chain's USDC, 6-dp   ← a Base stock's only hookless v4 quote
 * Returns null when USDC-quoting is requested on a chain without USDC configured.
 */
function quoteTokenFor(numeraire: Numeraire): { address: string; decimals: number } | null {
  const q = numeraire.priceSource.kind === "v4-twap" ? numeraire.priceSource.quote : "weth";
  if (q === "native-eth") return { address: ZERO_ADDRESS, decimals: 18 };
  if (q === "usdc") {
    const usdc = usdcAddressFor(numeraire.chainId);
    return usdc ? { address: usdc, decimals: USDC_DECIMALS } : null;
  }
  return { address: getChain(numeraire.chainId).weth, decimals: 18 };
}

/** Whether pricing this numeraire requires an ETH/USD price to finish. */
export function numeraireNeedsEthPrice(numeraire: Numeraire): boolean {
  return (
    !!numeraire.peg ||
    (numeraire.priceSource.kind === "v4-twap" && numeraire.priceSource.quote === "usdc")
  );
}

/** Reads a v4 pool's sqrtPriceX96, optionally at a historical block. */
export interface PoolPriceReader {
  latestBlockNumber(): Promise<bigint>;
  /** Returns null when the node cannot serve that block's state. */
  sqrtPriceX96At(poolId: `0x${string}`, blockNumber: bigint): Promise<bigint | null>;
}

export type NumeraireEthPrice = {
  /** ETH per ONE WHOLE unit of the numeraire. WETH is exactly 1. */
  ethPerUnit: number;
  method: "native-eth" | "fiat-peg" | "v4-twap";
  /** On-chain observations behind the number. 0 for non-pool sources. */
  samples: number;
};

export type NumeraireQuote = NumeraireEthPrice & {
  address: string;
  symbol: string;
  /** The numeraire's REAL decimals — never assume 18. */
  decimals: number;
  /** USD per one whole unit of the numeraire. */
  usdPerUnit: number;
};

/** Window sampled for a v4 TWAP, and how many observations across it. */
export const TWAP_WINDOW_SECONDS = 1800;
export const TWAP_SAMPLE_COUNT = 6;
/**
 * Below this many successful observations we return null rather than a quote.
 * Must stay > 1: one sample is a spot read, and shipping spot behind a TWAP
 * name is the exact failure this module exists to prevent.
 */
export const TWAP_MIN_SAMPLES = 3;
/** Bounds the metered RPC cost of pool-priced numeraires. */
export const QUOTE_CACHE_TTL_MS = 5 * 60 * 1000;

/** Seconds per block, used to turn the TWAP window into block offsets. */
const CHAIN_BLOCK_SECONDS: Record<number, number> = { 8453: 2, 42161: 0.25, 4663: 2 };
const DEFAULT_BLOCK_SECONDS = 2;

const Q96 = 2 ** 96;

/** Raw on-chain amount -> whole units, using the token's ACTUAL decimals. */
export function rawToWholeUnits(raw: bigint | string, decimals: number): number {
  const value = typeof raw === "bigint" ? raw : BigInt(raw || "0");
  return Number(value) / 10 ** decimals;
}

/**
 * Whole `quote` units per whole `base` unit, from a v4 pool's sqrtPriceX96.
 *
 * sqrtPriceX96 encodes sqrt(currency1_raw / currency0_raw) * 2^96, and Uniswap
 * orders currencies by ascending address — so which side is which depends on the
 * ACTUAL pair, not on an assumption that the other side is WETH. The decimal
 * shift is separate from the ordering: getting the ordering right with the wrong
 * decimals is still a silently wrong number.
 */
export function poolUnitPrice({
  sqrtPriceX96,
  baseAddress,
  baseDecimals,
  quoteAddress,
  quoteDecimals,
}: {
  sqrtPriceX96: bigint;
  baseAddress: string;
  baseDecimals: number;
  quoteAddress: string;
  quoteDecimals: number;
}): number | null {
  if (sqrtPriceX96 <= BigInt(0)) return null;
  const sqrtP = Number(sqrtPriceX96) / Q96;
  const rawPrice = sqrtP * sqrtP; // currency1 raw per currency0 raw
  if (!Number.isFinite(rawPrice) || rawPrice <= 0) return null;

  const baseIsCurrency0 = baseAddress.toLowerCase() < quoteAddress.toLowerCase();
  const rawBaseInQuote = baseIsCurrency0 ? rawPrice : 1 / rawPrice;
  const price = rawBaseInQuote * 10 ** (baseDecimals - quoteDecimals);
  return Number.isFinite(price) && price > 0 ? price : null;
}

/**
 * Log-space average — the aggregator a Uniswap TWAP uses (mean tick). Returns
 * null if any sample is non-positive, because a zero price is missing data, not
 * a cheap price.
 */
export function geometricMean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sumLogs = 0;
  for (const v of values) {
    if (!(v > 0) || !Number.isFinite(v)) return null;
    sumLogs += Math.log(v);
  }
  const mean = Math.exp(sumLogs / values.length);
  return Number.isFinite(mean) && mean > 0 ? mean : null;
}

/**
 * USD value of a raw numeraire amount. Returns null — NOT 0 — when the unit
 * price is unknown, so a caller cannot mistake "we don't know" for "it's worth
 * nothing". Zero raw is genuinely $0 regardless of price.
 */
export function valueRawUsd(
  raw: bigint | string,
  decimals: number,
  usdPerUnit: number | null,
): number | null {
  const value = typeof raw === "bigint" ? raw : BigInt(raw || "0");
  if (value === BigInt(0)) return 0;
  if (usdPerUnit === null || !Number.isFinite(usdPerUnit)) return null;
  return rawToWholeUnits(value, decimals) * usdPerUnit;
}

/**
 * A raw amount of `numeraire`, expressed as the equivalent raw wei of ETH.
 *
 * `deployed_tokens.lifetime_fees_weth` is WETH-DENOMINATED wei, not a WETH-token
 * balance, so this is the conversion that lets a non-WETH harvest be credited to
 * it without a schema change and without a units bug.
 *
 * Deliberately all-BigInt. The obvious float route —
 * `rawToWholeUnits(raw, d) * ethPerUnit * 1e18` — passes through Number on its
 * way to a wei-scale integer and starts shedding low-order digits well inside
 * realistic fee sizes. That is fine for a display string and not fine for a
 * ledger, so the ratio is scaled to an integer once and the rest stays exact.
 *
 * Returns null — never 0 — when the numeraire cannot be priced. A written 0 is
 * indistinguishable from "earned nothing", and the caller must skip the write
 * instead.
 */
export function numeraireRawToWeiEquivalent(
  raw: bigint,
  decimals: number,
  ethPerUnit: number | null,
): bigint | null {
  if (raw === BigInt(0)) return BigInt(0);
  if (ethPerUnit === null || !Number.isFinite(ethPerUnit) || ethPerUnit <= 0) return null;

  // Identity for WETH: 18 decimals at a ratio of exactly 1 must return the input
  // untouched rather than round-trip through the scaling below.
  if (decimals === 18 && ethPerUnit === 1) return raw;

  // Scale the ratio to an integer with generous headroom, then divide it back
  // out. RATIO_SCALE is 1e18, matching wei, so tiny ratios keep their digits.
  const RATIO_SCALE = BigInt(10) ** BigInt(18);
  const scaledRatio = BigInt(Math.round(ethPerUnit * 1e18));
  if (scaledRatio <= BigInt(0)) return null;

  // wei = raw / 10^decimals * ethPerUnit * 10^18
  //     = raw * scaledRatio * 10^18 / (10^decimals * RATIO_SCALE)
  const numerator = raw * scaledRatio * RATIO_SCALE;
  const denominator = BigInt(10) ** BigInt(decimals) * RATIO_SCALE;
  return numerator / denominator;
}

// ── cache ────────────────────────────────────────────────────────────────────
// Only the on-chain leg is cached (ETH/USD is fetched and cached elsewhere), so
// a stale ETH price can never be pinned into a numeraire quote.
type CacheEntry = { value: NumeraireEthPrice; expiresAt: number };
const ethPerUnitCache = new Map<string, CacheEntry>();

export function clearNumeraireQuoteCache() {
  ethPerUnitCache.clear();
}

function cacheKey(n: Numeraire) {
  return `${n.chainId}:${n.address}`;
}

// ── on-chain reader ──────────────────────────────────────────────────────────
const slot0Abi = [
  {
    type: "function",
    name: "getSlot0",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "protocolFee", type: "uint24" },
      { name: "lpFee", type: "uint24" },
    ],
  },
] as const;

/**
 * Historical `getSlot0` reads against the chain's Uniswap StateView. Historical
 * blocks need an archive-capable RPC; on a pruning node the older samples come
 * back null, the sample count falls under TWAP_MIN_SAMPLES and the quote fails
 * closed — which is the intended outcome, not a silent downgrade to spot.
 */
export function createOnChainPoolPriceReader(chainId: number): PoolPriceReader {
  const chain = getChain(chainId);
  const client = createPublicClient({
    chain: chain.viemChain,
    transport: http(chain.rpcUrl, { timeout: 15_000 }),
  });
  return {
    latestBlockNumber: () => client.getBlockNumber(),
    sqrtPriceX96At: async (poolId, blockNumber) => {
      try {
        const slot0 = (await client.readContract({
          address: chain.uniStateView,
          abi: slot0Abi,
          functionName: "getSlot0",
          args: [poolId as Hex],
          blockNumber,
        })) as readonly [bigint, number, number, number];
        return slot0[0];
      } catch {
        return null;
      }
    },
  };
}

// ── quoting ──────────────────────────────────────────────────────────────────

export type NumerairePriceOptions = {
  reader?: PoolPriceReader;
  /**
   * Required by fiat-pegged numeraires, to express the peg in ETH, AND by any
   * numeraire declaring a `peg` — without it the peg bound cannot be evaluated
   * and the price is refused rather than passed through unchecked.
   */
  ethPriceUsd?: number;
  ttlMs?: number;
  now?: number;
};

async function readV4Twap(
  numeraire: Numeraire,
  poolId: `0x${string}`,
  reader: PoolPriceReader,
  /** ETH/USD, required only for a USDC-quoted pool (to convert USD→ETH). */
  ethPriceUsd?: number,
): Promise<NumeraireEthPrice | null> {
  /* Price against the currency the pool ACTUALLY holds, with its REAL decimals.
   *
   * Uniswap v4 pools may hold NATIVE ETH (address(0)), WETH, or USDC, and the
   * registry says which via `priceSource.quote`. `bridgePoolKeyFor` honours it;
   * this used to assume WETH (18-dp) unconditionally. Two ways that bites: currency
   * ordering is by ascending address, so a numeraire sorting between the quote and
   * address(0) would have its price INVERTED; and a USDC pool's quote is 6-dp, so
   * reading it as 18-dp mis-scales the price by 10^12. Either sets the starting
   * tick of a real pool, which is unrecoverable.
   */
  const quote = quoteTokenFor(numeraire);
  if (!quote) return null;
  const quoteAddress = quote.address;
  const quoteDecimals = quote.decimals;
  const blockSeconds = CHAIN_BLOCK_SECONDS[numeraire.chainId] ?? DEFAULT_BLOCK_SECONDS;
  const step = BigInt(
    Math.max(1, Math.round(TWAP_WINDOW_SECONDS / TWAP_SAMPLE_COUNT / blockSeconds)),
  );

  let latest: bigint;
  try {
    latest = await reader.latestBlockNumber();
  } catch {
    return null;
  }

  const prices: number[] = [];
  for (let i = 0; i < TWAP_SAMPLE_COUNT; i++) {
    const offset = step * BigInt(i);
    if (offset >= latest) break;
    let sqrtPriceX96: bigint | null;
    try {
      sqrtPriceX96 = await reader.sqrtPriceX96At(poolId, latest - offset);
    } catch {
      sqrtPriceX96 = null;
    }
    if (sqrtPriceX96 === null) continue;
    const price = poolUnitPrice({
      sqrtPriceX96,
      baseAddress: numeraire.address,
      baseDecimals: numeraire.decimals,
      quoteAddress,
      quoteDecimals,
    });
    if (price !== null) prices.push(price);
  }

  // Fail closed rather than quietly degrade to a spot (or near-spot) read.
  if (prices.length < TWAP_MIN_SAMPLES) return null;
  const quotePerUnit = geometricMean(prices);
  if (quotePerUnit === null) return null;

  // For a WETH/native-ETH pool `quotePerUnit` IS ethPerUnit. For a USDC pool it is
  // the numeraire's price in USDC (~USD), so convert via ETH/USD. USDC is treated
  // as exactly $1 (a depeg is out of scope here; a registry `peg` can bound it).
  // Fail closed without an ETH/USD price rather than emit a USD figure as if ETH.
  if (numeraire.priceSource.kind === "v4-twap" && numeraire.priceSource.quote === "usdc") {
    if (!(ethPriceUsd && ethPriceUsd > 0)) return null;
    return { ethPerUnit: quotePerUnit / ethPriceUsd, method: "v4-twap", samples: prices.length };
  }
  return { ethPerUnit: quotePerUnit, method: "v4-twap", samples: prices.length };
}

/**
 * Whether a TWAP-derived price is consistent with the numeraire's declared peg.
 *
 * Numeraires without a `peg` are unaffected — there is nothing to check them
 * against, which is the situation for NVDA/TSLA/COIN.
 *
 * For one that HAS a peg, the pool is no longer the only source of truth, and a
 * TWAP that disagrees with the peg by more than the tolerance is far better
 * explained by a bad read (wrong pool, inverted ordering, wrong decimals, a
 * manipulated window) than by the dollar moving. Since this number sets the
 * starting tick of a pool that cannot be un-created, disagreement fails.
 *
 * Fails closed when `ethPriceUsd` is missing: an unverifiable price on a pegged
 * numeraire is exactly the case the bound exists for.
 */
function withinPeg(
  numeraire: Numeraire,
  ethPerUnit: number,
  ethPriceUsd: number | undefined,
): boolean {
  const peg = numeraire.peg;
  if (!peg) return true;
  if (!(typeof ethPriceUsd === "number" && ethPriceUsd > 0)) return false;

  const usdPerUnit = ethPerUnit * ethPriceUsd;
  if (!Number.isFinite(usdPerUnit) || usdPerUnit <= 0) return false;

  const tolerance = (peg.usd * peg.toleranceBps) / 10_000;
  return Math.abs(usdPerUnit - peg.usd) <= tolerance;
}

/**
 * ETH per one whole unit of `numeraire`, or null if it cannot be established.
 * WETH short-circuits to 1 with no RPC, so every existing WETH-paired launch
 * keeps byte-identical behaviour and pays no extra call.
 */
export async function numeraireEthPerUnit(
  numeraire: Numeraire,
  opts: NumerairePriceOptions = {},
): Promise<NumeraireEthPrice | null> {
  const source = numeraire.priceSource;

  if (source.kind === "native-eth") {
    return { ethPerUnit: 1, method: "native-eth", samples: 0 };
  }

  if (source.kind === "fiat-peg") {
    const ethPriceUsd = opts.ethPriceUsd ?? 0;
    if (!(ethPriceUsd > 0)) return null;
    return { ethPerUnit: source.usd / ethPriceUsd, method: "fiat-peg", samples: 0 };
  }

  const now = opts.now ?? Date.now();
  const ttlMs = opts.ttlMs ?? QUOTE_CACHE_TTL_MS;
  const key = cacheKey(numeraire);
  const cached = ethPerUnitCache.get(key);
  if (cached && cached.expiresAt > now) {
    // The peg is re-checked on the way OUT of the cache, not only on the way in.
    // A cached ethPerUnit was in-band against the ETH/USD price at write time,
    // but ETH/USD moves independently, so the same number can drift out of band
    // inside the TTL. Checking only on a miss would honour the bound for the
    // first read of each window and ignore it for every read after.
    return withinPeg(numeraire, cached.value.ethPerUnit, opts.ethPriceUsd)
      ? cached.value
      : null;
  }

  const reader = opts.reader ?? createOnChainPoolPriceReader(numeraire.chainId);
  const value = await readV4Twap(numeraire, source.poolId, reader, opts.ethPriceUsd);
  // A failure is never cached: a transient RPC outage must not pin "unavailable"
  // (or, worse, a stale price) for the whole TTL.
  if (value === null) return null;
  // Likewise never cache a price the peg rejected — caching it would pin a
  // known-bad number for the whole TTL, which is worse than the read itself.
  if (!withinPeg(numeraire, value.ethPerUnit, opts.ethPriceUsd)) return null;
  ethPerUnitCache.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

/**
 * `numeraireEthPerUnit`, but able to satisfy the peg bound on its own.
 *
 * The bound needs an ETH/USD price. The launch paths that set a starting tick
 * call this without one, so without this wrapper a pegged numeraire would be
 * admitted to the registry and then refused at every launch — safe, and
 * useless. The fee-harvest cron uses it for the same reason: it has a numeraire
 * and no price, and it must not credit revenue from an unchecked one.
 *
 * This is the peg-enforcing entry point. Prefer it over `numeraireEthPerUnit`
 * anywhere the price feeds money — a tick, a ledger write, a payout.
 *
 * Only a numeraire that actually declares a `peg` pays for the extra price
 * lookup. WETH short-circuits before any of this, and NVDA/TSLA/COIN have no
 * peg, so the existing fleet adds zero calls and zero new failure modes.
 *
 * Fails closed when the price is unavailable: an unverifiable price on a pegged
 * numeraire is exactly the case the bound exists for, and a deploy cannot be
 * undone.
 */
export async function priceNumeraireChecked(
  numeraire: Numeraire,
  opts: NumerairePriceOptions & {
    /** Injectable for tests; defaults to the shared CoinGecko/Coinbase reader. */
    ethPriceUsdFetcher?: () => Promise<number>;
  } = {},
): Promise<NumeraireEthPrice | null> {
  // Pegged numeraires need ETH/USD for the bound; USDC-quoted ones need it to
  // convert their USD price to ETH. Everything else prices without it.
  if (!numeraireNeedsEthPrice(numeraire)) return numeraireEthPerUnit(numeraire, opts);
  if (typeof opts.ethPriceUsd === "number" && opts.ethPriceUsd > 0) {
    return numeraireEthPerUnit(numeraire, opts);
  }

  let ethPriceUsd: number;
  try {
    ethPriceUsd = await (opts.ethPriceUsdFetcher ?? getEthPriceUsd)();
  } catch {
    return null;
  }
  if (!(ethPriceUsd > 0)) return null;

  return numeraireEthPerUnit(numeraire, { ...opts, ethPriceUsd });
}

/**
 * Full quote for `numeraire`: decimals + USD per whole unit. Null when either
 * the numeraire price or the ETH/USD price is unavailable — callers must not
 * substitute the ETH price or 0.
 */
export async function quoteNumeraire(
  numeraire: Numeraire,
  opts: NumerairePriceOptions & { ethPriceUsd: number },
): Promise<NumeraireQuote | null> {
  const { ethPriceUsd } = opts;
  if (!(ethPriceUsd > 0)) return null;

  const eth = await numeraireEthPerUnit(numeraire, opts);
  if (eth === null) return null;

  const usdPerUnit = eth.ethPerUnit * ethPriceUsd;
  if (!Number.isFinite(usdPerUnit) || usdPerUnit <= 0) return null;

  return {
    ...eth,
    address: numeraire.address,
    symbol: numeraire.symbol,
    decimals: numeraire.decimals,
    usdPerUnit,
  };
}
