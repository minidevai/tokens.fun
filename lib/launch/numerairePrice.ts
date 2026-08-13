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
import type { Numeraire } from "@/lib/launch/numeraires";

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
  /** Required only by fiat-pegged numeraires, to express the peg in ETH. */
  ethPriceUsd?: number;
  ttlMs?: number;
  now?: number;
};

async function readV4Twap(
  numeraire: Numeraire,
  poolId: `0x${string}`,
  reader: PoolPriceReader,
): Promise<NumeraireEthPrice | null> {
  const chain = getChain(numeraire.chainId);
  /* Price against the currency the pool ACTUALLY holds.
   *
   * Uniswap v4 pools may hold NATIVE ETH (address(0)) rather than WETH, and the
   * registry says which via `priceSource.quote`. `bridgePoolKeyFor` honours it;
   * this did not, and used the chain's WETH unconditionally. Since currency
   * ordering is by ascending address, a numeraire sorting between address(0) and
   * the chain's WETH would have its price INVERTED — and that number sets the
   * starting tick of a real pool, which is unrecoverable.
   */
  const quoteAddress =
    numeraire.priceSource.kind === "v4-twap" && numeraire.priceSource.quote === "native-eth"
      ? "0x0000000000000000000000000000000000000000"
      : chain.weth;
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
      quoteDecimals: 18,
    });
    if (price !== null) prices.push(price);
  }

  // Fail closed rather than quietly degrade to a spot (or near-spot) read.
  if (prices.length < TWAP_MIN_SAMPLES) return null;
  const ethPerUnit = geometricMean(prices);
  if (ethPerUnit === null) return null;
  return { ethPerUnit, method: "v4-twap", samples: prices.length };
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
  if (cached && cached.expiresAt > now) return cached.value;

  const reader = opts.reader ?? createOnChainPoolPriceReader(numeraire.chainId);
  const value = await readV4Twap(numeraire, source.poolId, reader);
  // A failure is never cached: a transient RPC outage must not pin "unavailable"
  // (or, worse, a stale price) for the whole TTL.
  if (value === null) return null;
  ethPerUnitCache.set(key, { value, expiresAt: now + ttlMs });
  return value;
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
