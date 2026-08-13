import { createPublicClient, http, parseAbiItem, type Hex } from "viem";
import { base } from "viem/chains";
import { eq, and, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { DOPPLER_CONTRACTS } from "@/lib/contracts/dopplerContracts";
import { ensureRevenueLedger, upsertRevenueLedger, type LedgerEntry } from "@/lib/revenue-ledger";
import { defaultNumeraire, getNumeraire } from "@/lib/launch/numeraires";
import { quoteNumeraire, valueRawUsd } from "@/lib/launch/numerairePrice";

const WETH_ADDRESS = DOPPLER_CONTRACTS.WETH.toLowerCase();
const COLLECT_EVENT_BATCH_SIZE = BigInt(500_000);
export const DOPPLER_COLLECT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DOPPLER_COLLECT_EVENT_CONTRACTS = [
  DOPPLER_CONTRACTS.DopplerHookInitializer,
  DOPPLER_CONTRACTS.MulticurveInitializer,
  DOPPLER_CONTRACTS.ScheduledMulticurveInitializer,
  DOPPLER_CONTRACTS.DecayMulticurveInitializer,
  DOPPLER_CONTRACTS.StreamableFeesLocker,
  DOPPLER_CONTRACTS.StreamableFeesLockerV2,
] as const;

const COLLECT_EVENT_ABI = parseAbiItem(
  "event Collect(bytes32 indexed poolId, uint256 fees0, uint256 fees1)"
);

export const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
    ],
  },
] as const;

export const REHYPE_HOOK_FEES_ABI = [
  {
    name: "getHookFees",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
      { name: "beneficiaryFees0", type: "uint128" },
      { name: "beneficiaryFees1", type: "uint128" },
      { name: "airlockOwnerFees0", type: "uint128" },
      { name: "airlockOwnerFees1", type: "uint128" },
      { name: "customFee", type: "uint24" },
    ],
  },
] as const;

export type DopplerCollectedFees = {
  collectedFees0Raw: string;
  collectedFees1Raw: string;
  collectCount: number;
  lastCollectAt: Date | null;
};

export type TokenSideFees = {
  tokenFeesRaw: string;
  /** The non-token side of the pool, in the NUMERAIRE's raw units. */
  numeraireFeesRaw: string;
  /**
   * @deprecated Alias of `numeraireFeesRaw`, kept because the /api/revenue JSON
   * shape is read by `hooks/useDopplerAdmin.ts` and `AdminPageClient.tsx`. The
   * side is only WETH when the pool's numeraire is WETH. Remove once those
   * consumers move to `numeraireFeesRaw` (tracked as a follow-up).
   */
  wethFeesRaw: string;
  tokenIsCurrency0: boolean;
};

export type DopplerGrossPendingFees = {
  fees0Raw: string;
  fees1Raw: string;
  beneficiaryFees0Raw: string;
  beneficiaryFees1Raw: string;
  airlockOwnerFees0Raw: string;
  airlockOwnerFees1Raw: string;
  contractAddress: string | null;
};

export function resolveGrossPendingFees({
  fees0,
  fees1,
  beneficiaryFees0,
  beneficiaryFees1,
  airlockOwnerFees0,
  airlockOwnerFees1,
}: {
  fees0: bigint;
  fees1: bigint;
  beneficiaryFees0: bigint;
  beneficiaryFees1: bigint;
  airlockOwnerFees0: bigint;
  airlockOwnerFees1: bigint;
}) {
  return {
    grossFees0: fees0 > beneficiaryFees0 + airlockOwnerFees0
      ? fees0
      : beneficiaryFees0 + airlockOwnerFees0,
    grossFees1: fees1 > beneficiaryFees1 + airlockOwnerFees1
      ? fees1
      : beneficiaryFees1 + airlockOwnerFees1,
  };
}

type FeeContractLookup = {
  poolId?: string | null;
  locker?: string | null;
  poolHook?: string | null;
  tokenAdmin?: string | null;
};

function getRpcUrl() {
  return (
    process.env.BASE_RPC_URL ||
    (process.env.ALCHEMY_API_KEY
      ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
      : null) ||
    "https://base.publicnode.com"
  );
}

function normalizeHex(value: unknown, length: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!new RegExp(`^0x[0-9a-f]{${length}}$`).test(trimmed)) return null;
  return trimmed;
}

export function mapPoolFeesToTokenSides({
  tokenAddress,
  pairedToken,
  fees0Raw,
  fees1Raw,
}: {
  tokenAddress: string;
  pairedToken?: string | null;
  fees0Raw: string;
  fees1Raw: string;
}): TokenSideFees {
  const token = tokenAddress.toLowerCase();
  const pair = (pairedToken || WETH_ADDRESS).toLowerCase();
  const tokenIsCurrency0 = token < pair;
  const numeraireFeesRaw = tokenIsCurrency0 ? fees1Raw : fees0Raw;

  return {
    tokenFeesRaw: tokenIsCurrency0 ? fees0Raw : fees1Raw,
    numeraireFeesRaw,
    wethFeesRaw: numeraireFeesRaw,
    tokenIsCurrency0,
  };
}

export function getCollectFeesContractCandidates({
  locker,
  poolHook,
}: {
  locker?: string | null;
  poolHook?: string | null;
}) {
  const candidates = [
    locker,
    poolHook,
    DOPPLER_CONTRACTS.DopplerHookInitializer,
    DOPPLER_CONTRACTS.MulticurveInitializer,
    DOPPLER_CONTRACTS.ScheduledMulticurveInitializer,
    DOPPLER_CONTRACTS.DecayMulticurveInitializer,
    DOPPLER_CONTRACTS.StreamableFeesLocker,
    DOPPLER_CONTRACTS.StreamableFeesLockerV2,
  ];

  return Array.from(
    new Map(
      candidates
        .filter((value): value is string => !!value)
        .map((value) => [value.toLowerCase(), value as `0x${string}`])
    ).values()
  );
}

export function getCollectEventContractCandidates() {
  return Array.from(
    new Map(
      DOPPLER_COLLECT_EVENT_CONTRACTS.map((value) => [
        value?.toLowerCase(),
        value as `0x${string}`,
      ])
        .filter((entry): entry is [string, `0x${string}`] => Boolean(entry[0]))
    ).values()
  );
}

export async function getCollectedPoolFees({
  poolId,
  fromBlock,
}: {
  poolId?: string | null;
  fromBlock?: bigint | null;
}): Promise<DopplerCollectedFees> {
  const normalizedPoolId = normalizeHex(poolId, 64);
  if (!normalizedPoolId) {
    return {
      collectedFees0Raw: "0",
      collectedFees1Raw: "0",
      collectCount: 0,
      lastCollectAt: null,
    };
  }

  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });

  const latestBlock = await publicClient.getBlockNumber();
  const startBlock = fromBlock && fromBlock > BigInt(0) ? fromBlock : BigInt(0);
  let fees0Total = BigInt(0);
  let fees1Total = BigInt(0);
  let collectCount = 0;
  let lastCollectAt: Date | null = null;
  const blockTimestampCache = new Map<bigint, bigint>();

  for (
    let batchStart = startBlock;
    batchStart <= latestBlock;
    batchStart += COLLECT_EVENT_BATCH_SIZE + BigInt(1)
  ) {
    const batchEnd =
      batchStart + COLLECT_EVENT_BATCH_SIZE > latestBlock
        ? latestBlock
        : batchStart + COLLECT_EVENT_BATCH_SIZE;

    const logs = await publicClient.getLogs({
      address: getCollectEventContractCandidates(),
      event: COLLECT_EVENT_ABI,
      args: { poolId: normalizedPoolId as Hex },
      fromBlock: batchStart,
      toBlock: batchEnd,
      strict: false,
    });

    for (const log of logs) {
      const fees0 = log.args.fees0;
      const fees1 = log.args.fees1;
      if (typeof fees0 !== "bigint" || typeof fees1 !== "bigint") continue;

      fees0Total += fees0;
      fees1Total += fees1;
      collectCount++;

      let blockTimestamp: bigint | null = null;
      if (log.blockNumber) {
        if (!blockTimestampCache.has(log.blockNumber)) {
          const block = await publicClient.getBlock({ blockNumber: log.blockNumber });
          blockTimestampCache.set(log.blockNumber, block.timestamp);
        }
        blockTimestamp = blockTimestampCache.get(log.blockNumber) ?? null;
      }

      if (blockTimestamp) {
        const collectedAt = new Date(Number(blockTimestamp) * 1000);
        if (!lastCollectAt || collectedAt > lastCollectAt) {
          lastCollectAt = collectedAt;
        }
      }
    }
  }

  return {
    collectedFees0Raw: fees0Total.toString(),
    collectedFees1Raw: fees1Total.toString(),
    collectCount,
    lastCollectAt,
  };
}

export async function simulatePendingPoolFees({
  poolId,
  locker,
  poolHook,
  tokenAdmin,
}: FeeContractLookup) {
  if (!poolId) {
    return {
      fees0Raw: "0",
      fees1Raw: "0",
      contractAddress: null,
    };
  }

  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });

  const account =
    (normalizeHex(tokenAdmin, 40) as `0x${string}` | null) ||
    (DOPPLER_CONTRACTS.Airlock as `0x${string}`);

  for (const contractAddress of getCollectFeesContractCandidates({ locker, poolHook })) {
    try {
      const { result } = await publicClient.simulateContract({
        address: contractAddress,
        abi: COLLECT_FEES_ABI,
        functionName: "collectFees",
        args: [poolId as Hex],
        account,
      });

      const [fees0, fees1] = result as [bigint, bigint];
      return {
        fees0Raw: fees0.toString(),
        fees1Raw: fees1.toString(),
        contractAddress,
      };
    } catch {
      continue;
    }
  }

  return {
    fees0Raw: "0",
    fees1Raw: "0",
    contractAddress: null,
  };
}

export async function getGrossPendingPoolFees({
  poolId,
  feeType,
}: {
  poolId?: string | null;
  feeType?: string | null;
}): Promise<DopplerGrossPendingFees> {
  if (!poolId || feeType !== "rehype") {
    return {
      fees0Raw: "0",
      fees1Raw: "0",
      beneficiaryFees0Raw: "0",
      beneficiaryFees1Raw: "0",
      airlockOwnerFees0Raw: "0",
      airlockOwnerFees1Raw: "0",
      contractAddress: null,
    };
  }

  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });

  try {
    const result = await publicClient.readContract({
      address: DOPPLER_CONTRACTS.RehypeDopplerHookInitializer as `0x${string}`,
      abi: REHYPE_HOOK_FEES_ABI,
      functionName: "getHookFees",
      args: [poolId as Hex],
    });

    const [
      fees0,
      fees1,
      beneficiaryFees0,
      beneficiaryFees1,
      airlockOwnerFees0,
      airlockOwnerFees1,
    ] = result;

    const { grossFees0, grossFees1 } = resolveGrossPendingFees({
      fees0,
      fees1,
      beneficiaryFees0,
      beneficiaryFees1,
      airlockOwnerFees0,
      airlockOwnerFees1,
    });

    return {
      fees0Raw: grossFees0.toString(),
      fees1Raw: grossFees1.toString(),
      beneficiaryFees0Raw: beneficiaryFees0.toString(),
      beneficiaryFees1Raw: beneficiaryFees1.toString(),
      airlockOwnerFees0Raw: airlockOwnerFees0.toString(),
      airlockOwnerFees1Raw: airlockOwnerFees1.toString(),
      contractAddress: DOPPLER_CONTRACTS.RehypeDopplerHookInitializer,
    };
  } catch {
    return {
      fees0Raw: "0",
      fees1Raw: "0",
      beneficiaryFees0Raw: "0",
      beneficiaryFees1Raw: "0",
      airlockOwnerFees0Raw: "0",
      airlockOwnerFees1Raw: "0",
      contractAddress: null,
    };
  }
}

// ETH/USD used to value the WETH side of LP fees. CoinGecko primary, Coinbase
// spot fallback. Returning 0 here silently zeros the WETH side of EVERY token's
// fee revenue (usually the larger side), so a fallback is essential and callers
// must skip the write when this is 0.
export async function getEthPriceUsdForRefresh(): Promise<number> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      { next: { revalidate: 300 } },
    );
    if (res.ok) {
      const p = Number((await res.json())?.ethereum?.usd);
      if (p > 0) return p;
    }
  } catch {
    /* fall through to Coinbase */
  }
  try {
    const res = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot", {
      next: { revalidate: 300 },
    });
    if (res.ok) {
      const p = Number((await res.json())?.data?.amount);
      if (p > 0) return p;
    }
  } catch {
    /* give up */
  }
  return 0;
}

// Live token prices (GeckoTerminal multi, 30/call). The token-side of fee
// revenue is valued at the token's USD price; cached_price_usd is frequently
// 0/stale, which would silently zero out the token side. Fetch a reliable
// price for any token missing a cached one so both fee sides are counted.
async function fetchLiveTokenPrices(
  addresses: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (let i = 0; i < addresses.length; i += 30) {
    const batch = addresses.slice(i, i + 30);
    if (batch.length === 0) continue;
    try {
      const res = await fetch(
        `https://api.geckoterminal.com/api/v2/networks/base/tokens/multi/${batch.join(",")}`,
        { next: { revalidate: 120 } },
      );
      if (!res.ok) continue;
      const arr = (await res.json())?.data ?? [];
      for (const t of arr) {
        const a = t?.attributes;
        const addr = a?.address?.toLowerCase();
        const p = Number(a?.price_usd) || 0;
        if (addr && p > 0) map.set(addr, p);
      }
    } catch {
      // skip this batch — the token keeps its cached price
    }
  }
  return map;
}

// Free RPCs cap eth_getLogs at ~10k blocks; keep chunks under that so the cron
// can run on mainnet.base.org (no Alchemy) — set BASE_RPC_URL to it.
const INCREMENTAL_BATCH = BigInt(9000);

// Global scan cursor (last block we've folded fees up to). Kept in a tiny table
// to avoid a schema migration.
async function getScanCursor(): Promise<bigint | null> {
  await db.execute(
    sql`CREATE TABLE IF NOT EXISTS revenue_scan_state (id text PRIMARY KEY, last_block bigint NOT NULL)`,
  );
  const res = await db.execute(
    sql`SELECT last_block FROM revenue_scan_state WHERE id = 'doppler' LIMIT 1`,
  );
  const r = res.rows?.[0] as { last_block: string } | undefined;
  return r ? BigInt(r.last_block) : null;
}
async function setScanCursor(block: bigint) {
  await db.execute(
    sql`INSERT INTO revenue_scan_state (id, last_block) VALUES ('doppler', ${block.toString()})
        ON CONFLICT (id) DO UPDATE SET last_block = ${block.toString()}`,
  );
}

// One batched pass over [from, to] across ALL Doppler fee contracts (no poolId
// filter), summing Collect fees per poolId — turns N per-token scans into a few
// range scans total, regardless of token count.
async function collectFeesByPool(poolIds: Set<string>, from: bigint, to: bigint) {
  const client = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });
  const out = new Map<string, { f0: bigint; f1: bigint; n: number }>();
  const contracts = getCollectEventContractCandidates();
  for (let b = from; b <= to; b += INCREMENTAL_BATCH + BigInt(1)) {
    const end = b + INCREMENTAL_BATCH > to ? to : b + INCREMENTAL_BATCH;
    const logs = await client.getLogs({
      address: contracts,
      event: COLLECT_EVENT_ABI,
      fromBlock: b,
      toBlock: end,
      strict: false,
    });
    for (const log of logs) {
      const pid = (log.args.poolId as string | undefined)?.toLowerCase();
      const f0 = log.args.fees0;
      const f1 = log.args.fees1;
      if (!pid || !poolIds.has(pid)) continue;
      if (typeof f0 !== "bigint" || typeof f1 !== "bigint") continue;
      const cur = out.get(pid) ?? { f0: BigInt(0), f1: BigInt(0), n: 0 };
      cur.f0 += f0;
      cur.f1 += f1;
      cur.n += 1;
      out.set(pid, cur);
    }
  }
  return out;
}

/**
 * Launched tokens are DERC20/Clanker ERC20s, always 18 decimals. The NUMERAIRE
 * side is the one that varies, and it is read from the registry — never assumed.
 */
const LAUNCHED_TOKEN_DECIMALS = 18;

/** Just enough of a numeraire quote to value the non-token side of a pool. */
export type NumeraireValuation = { usdPerUnit: number; decimals: number };

/**
 * USD value of one pool's fees.
 *
 * Returns null — never a partial number — when the numeraire side is non-zero
 * but its price is unknown. Callers must skip the write: the same reasoning as
 * `refreshDopplerFeeRevenue` skipping on a missing ETH price. Persisting the
 * token side alone understates revenue just as silently as valuing MINI at the
 * ETH price overstates it.
 */
export function revenueUsdFor(
  token: { tokenAddress: string; pairedToken: string | null; cachedPriceUsd: string | null },
  fees0Raw: string,
  fees1Raw: string,
  numeraire: NumeraireValuation | null,
): number | null {
  const fees = mapPoolFeesToTokenSides({
    tokenAddress: token.tokenAddress,
    pairedToken: token.pairedToken,
    fees0Raw,
    fees1Raw,
  });
  const tokenPriceUsd = Number(token.cachedPriceUsd || "0");
  const tokenUsd = valueRawUsd(fees.tokenFeesRaw, LAUNCHED_TOKEN_DECIMALS, tokenPriceUsd) ?? 0;
  const numeraireUsd = valueRawUsd(
    fees.numeraireFeesRaw,
    numeraire?.decimals ?? LAUNCHED_TOKEN_DECIMALS,
    numeraire?.usdPerUnit ?? null,
  );
  if (numeraireUsd === null) return null;
  return tokenUsd + numeraireUsd;
}

/**
 * The `dopplerCollectedRevenueUsd` fields for an update.
 *
 * A null `revenueUsd` means the numeraire could not be priced. In that case the
 * column is OMITTED, not nulled: nulling would replace a real, previously
 * computed revenue figure with something the UI renders as $0. This is the same
 * rule `refreshDopplerFeeRevenue` already follows when the ETH price is missing
 * — skip the write, leave the last known good value alone.
 */
export function revenueUsdUpdateFields(
  revenueUsd: number | null,
): { dopplerCollectedRevenueUsd?: string | null } {
  if (revenueUsd === null) return {};
  return { dopplerCollectedRevenueUsd: revenueUsd > 0 ? revenueUsd.toString() : null };
}

/**
 * One quote per DISTINCT (chain, numeraire) across the whole refresh, so a run
 * over N tokens costs at most one metered price read per numeraire — not N.
 * A numeraire that is not allow-listed resolves to null and its tokens are
 * skipped: we do not know its decimals or its price, so any number we wrote
 * would be a guess.
 */
async function resolveNumeraireValuations(
  tokens: { chainId: number; pairedToken: string | null }[],
  ethPriceUsd: number,
): Promise<Map<string, NumeraireValuation | null>> {
  const out = new Map<string, NumeraireValuation | null>();
  for (const token of tokens) {
    const key = numeraireKey(token);
    if (out.has(key)) continue;
    const entry = resolveNumeraireEntry(token);
    if (!entry) {
      out.set(key, null);
      continue;
    }
    const quote = await quoteNumeraire(entry, { ethPriceUsd });
    out.set(key, quote ? { usdPerUnit: quote.usdPerUnit, decimals: quote.decimals } : null);
  }
  return out;
}

function numeraireKey(token: { chainId: number; pairedToken: string | null }) {
  return `${token.chainId}:${(token.pairedToken || WETH_ADDRESS).toLowerCase()}`;
}

function resolveNumeraireEntry(token: { chainId: number; pairedToken: string | null }) {
  // A null pairedToken is a legacy row from before the column was populated;
  // those pools were all WETH. A NON-null value must be allow-listed — an
  // unknown address means unknown decimals and unknown price.
  if (!token.pairedToken) {
    try {
      return defaultNumeraire(token.chainId);
    } catch {
      return null;
    }
  }
  return getNumeraire(token.chainId, token.pairedToken);
}

// Incremental + batched refresh. First run bootstraps each pool's cumulative
// fees via a one-time targeted scan; every run after that only scans new blocks
// (one batched pass) and folds the delta into the cached cumulative — a few
// eth_getLogs per run instead of re-scanning all history for every token.
export async function refreshDopplerFeeRevenue() {
  const tokens = await db
    .select({
      id: deployedTokens.id,
      tokenAddress: deployedTokens.tokenAddress,
      name: deployedTokens.name,
      pairedToken: deployedTokens.pairedToken,
      chainId: deployedTokens.chainId,
      poolId: deployedTokens.poolId,
      blockNumber: deployedTokens.blockNumber,
      cachedPriceUsd: deployedTokens.cachedPriceUsd,
      fees0: deployedTokens.dopplerCollectedFees0Raw,
      fees1: deployedTokens.dopplerCollectedFees1Raw,
      count: deployedTokens.dopplerCollectCount,
    })
    .from(deployedTokens)
    // protocol filter is defense-in-depth: Clanker rows have null poolId today, but
    // don't rely on that invariant — never let a Clanker token into the Doppler scan.
    .where(and(eq(deployedTokens.protocol, "doppler"), isNotNull(deployedTokens.poolId)));

  const ethPriceUsd = await getEthPriceUsdForRefresh();
  // Without a valid ETH price we'd value the numeraire side of every token's fees
  // at $0 (usually the majority of the revenue). Skip the whole refresh rather
  // than persist corrupted, numeraire-less numbers.
  if (!(ethPriceUsd > 0)) {
    return { mode: "skipped", reason: "no ETH price", totalTokens: tokens.length };
  }
  // One metered price read per distinct numeraire for the whole run. WETH costs
  // zero on-chain calls; a pool-priced numeraire costs one cached TWAP read.
  const numeraireValuations = await resolveNumeraireValuations(tokens, ethPriceUsd);
  let skippedNoNumerairePrice = 0;
  const fetchedAt = new Date();
  const client = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 20_000 }),
  });
  const latest = await client.getBlockNumber();
  const cursor = await getScanCursor();

  // Reliable token prices for any token whose cached price is 0/stale, so the
  // token-side of fee revenue isn't silently dropped to $0.
  const livePrices = await fetchLiveTokenPrices(
    tokens
      .filter((t) => !(Number(t.cachedPriceUsd || "0") > 0))
      .map((t) => t.tokenAddress),
  );
  const withLivePrice = <T extends { tokenAddress: string; cachedPriceUsd: string | null }>(
    token: T,
  ): T => {
    if (Number(token.cachedPriceUsd || "0") > 0) return token;
    const live = livePrices.get(token.tokenAddress.toLowerCase());
    return live && live > 0 ? { ...token, cachedPriceUsd: String(live) } : token;
  };

  // Mirror each token's realized revenue into the append-only ledger (survives
  // deletion). Isolated in try/catch so a ledger failure never breaks the
  // primary revenue refresh — existing behavior is untouched if this throws.
  const ledgerEntries: LedgerEntry[] = [];
  const flushLedger = async () => {
    if (ledgerEntries.length === 0) return;
    try {
      await ensureRevenueLedger();
      await upsertRevenueLedger(ledgerEntries);
    } catch (err) {
      console.error("[doppler-fee-revenue] ledger upsert failed (non-fatal):", err);
    }
  };

  // ── Bootstrap (first run only): targeted per-token full scan, once. ────────
  if (cursor === null) {
    let updated = 0;
    for (const token of tokens) {
      const collected = await getCollectedPoolFees({
        poolId: token.poolId,
        fromBlock: token.blockNumber ?? null,
      });
      const revenueUsd = revenueUsdFor(
        withLivePrice(token),
        collected.collectedFees0Raw,
        collected.collectedFees1Raw,
        numeraireValuations.get(numeraireKey(token)) ?? null,
      );
      // No numeraire price => we cannot value this pool. Persist the raw fees
      // (they are facts) but never a made-up USD figure.
      if (revenueUsd === null) skippedNoNumerairePrice++;
      await db
        .update(deployedTokens)
        .set({
          dopplerCollectedFees0Raw: collected.collectedFees0Raw,
          dopplerCollectedFees1Raw: collected.collectedFees1Raw,
          ...revenueUsdUpdateFields(revenueUsd),
          dopplerCollectCount: collected.collectCount,
          dopplerLastCollectedAt: collected.lastCollectAt,
          dopplerFeeLastFetchedAt: fetchedAt,
        })
        .where(eq(deployedTokens.id, token.id));
      if (revenueUsd !== null && revenueUsd > 0) {
        ledgerEntries.push({ tokenAddress: token.tokenAddress, name: token.name, revenueUsd });
      }
      if (collected.collectCount > 0) updated++;
    }
    await flushLedger();
    await setScanCursor(latest);
    return {
      mode: "bootstrap",
      updated,
      totalTokens: tokens.length,
      skippedNoNumerairePrice,
      source: "chain-logs",
    };
  }

  // ── Incremental: one batched pass over new blocks, fold deltas in. ─────────
  const poolIds = new Set(tokens.filter((t) => t.poolId).map((t) => t.poolId!.toLowerCase()));
  const from = cursor + BigInt(1);
  const byPool = latest >= from
    ? await collectFeesByPool(poolIds, from, latest)
    : new Map<string, { f0: bigint; f1: bigint; n: number }>();

  // Single pass over all tokens: add any new fees to the cumulative, and
  // recompute USD (no RPC) so revenue tracks the latest price either way.
  let updated = 0;
  for (const token of tokens) {
    const delta = token.poolId ? byPool.get(token.poolId.toLowerCase()) : undefined;
    const newF0 = (BigInt(token.fees0 || "0") + (delta?.f0 ?? BigInt(0))).toString();
    const newF1 = (BigInt(token.fees1 || "0") + (delta?.f1 ?? BigInt(0))).toString();
    if (newF0 === "0" && newF1 === "0") continue; // nothing collected ever
    const revenueUsd = revenueUsdFor(
      withLivePrice(token),
      newF0,
      newF1,
      numeraireValuations.get(numeraireKey(token)) ?? null,
    );
    if (revenueUsd === null) skippedNoNumerairePrice++;
    await db
      .update(deployedTokens)
      .set({
        dopplerCollectedFees0Raw: newF0,
        dopplerCollectedFees1Raw: newF1,
        ...revenueUsdUpdateFields(revenueUsd),
        dopplerCollectCount: (token.count || 0) + (delta?.n ?? 0),
        ...(delta ? { dopplerLastCollectedAt: fetchedAt } : {}),
        dopplerFeeLastFetchedAt: fetchedAt,
      })
      .where(eq(deployedTokens.id, token.id));
    if (revenueUsd !== null && revenueUsd > 0) {
      ledgerEntries.push({ tokenAddress: token.tokenAddress, name: token.name, revenueUsd });
    }
    if (delta) updated++;
  }

  await flushLedger();
  await setScanCursor(latest);
  return {
    mode: "incremental",
    updated,
    skippedNoNumerairePrice,
    scannedFrom: from.toString(),
    scannedTo: latest.toString(),
    source: "chain-logs-incremental",
  };
}

export async function refreshSingleDopplerFeeRevenue({
  id,
  poolId,
  blockNumber,
}: {
  id: string;
  poolId?: string | null;
  blockNumber?: bigint | null;
}) {
  const fetchedAt = new Date();
  const collected = await getCollectedPoolFees({
    poolId,
    fromBlock: blockNumber ?? null,
  });

  await db
    .update(deployedTokens)
    .set({
      dopplerCollectedFees0Raw: collected.collectedFees0Raw,
      dopplerCollectedFees1Raw: collected.collectedFees1Raw,
      dopplerCollectedRevenueUsd: null,
      dopplerCollectCount: collected.collectCount,
      dopplerLastCollectedAt: collected.lastCollectAt,
      dopplerFeeLastFetchedAt: fetchedAt,
    })
    .where(eq(deployedTokens.id, id));

  return {
    ...collected,
    fetchedAt,
  };
}
