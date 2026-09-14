import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";
import { withDbRetry } from "@/lib/db-retry";
import { getPlatformSwapFeeRevenue } from "@/lib/platform-swap-fees";
import { sumLedgerRevenueUsd } from "@/lib/revenue-ledger";
import { getChain, isSupportedChain } from "@/lib/chains/registry";
import { getNumeraire } from "@/lib/launch/numeraires";
import { coinUsdViaNumeraire } from "@/lib/launch/numeraireCoinUsd";
import { createOnChainPoolPriceReader, type PoolPriceReader } from "@/lib/launch/numerairePrice";
import { getEthPriceUsd } from "@/lib/launch/ethPriceUsd";

// MINI is excluded from the platform aggregates (it's the platform's own token).
const MINI_TOKEN_ADDRESS = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

// Upsert today's platform aggregates into the dashboard's daily-snapshot table
// so the dashboard's window filter (7d/30d/all) has gap-free daily history
// without a separate cron. Runs off the back of the every-10-min market refresh.
// Only the platform columns are written here; the dashboard fills mini_* itself.
//
// launched_fees_usd = LP fees (Stream A, split among beneficiaries).
// platform_swap_fees_weth = the platform's own swap-fee revenue (Stream B, WETH
// to the treasury) — cumulative NATIVE WETH so the dashboard values it at the
// current ETH price on read (avoids mixing per-day prices when differencing).
async function recordDailySnapshot(swapFeesWeth: number | null): Promise<void> {
  // launched_fees_usd from the revenue ledger (survives token deletion); fall
  // back to the live sum over deployed_tokens when the ledger isn't seeded.
  let launchedFeesUsd = await sumLedgerRevenueUsd();
  if (launchedFeesUsd == null) {
    const r = await db.execute(sql`
      SELECT COALESCE(SUM(CASE WHEN lower(token_address) <> ${MINI_TOKEN_ADDRESS} THEN CAST(NULLIF(doppler_collected_revenue_usd, '') AS numeric) END), 0) AS t
      FROM deployed_tokens`);
    launchedFeesUsd = Number((r.rows?.[0] as { t: string | number } | undefined)?.t ?? 0) || 0;
  }
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS dashboard_daily_snapshots (
      day date PRIMARY KEY,
      market_cap double precision, volume24h double precision, liquidity double precision,
      mini_price double precision, mini_market_cap double precision, mini_volume double precision,
      mini_fees_usd double precision, launched_fees_usd double precision,
      platform_swap_fees_weth double precision,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
  // Existing installs won't have the newest column yet.
  await db.execute(sql`
    ALTER TABLE dashboard_daily_snapshots ADD COLUMN IF NOT EXISTS platform_swap_fees_weth double precision`);
  await db.execute(sql`
    INSERT INTO dashboard_daily_snapshots (day, market_cap, volume24h, liquidity, launched_fees_usd, updated_at)
    SELECT CURRENT_DATE,
      COALESCE(SUM(CASE WHEN lower(token_address) <> ${MINI_TOKEN_ADDRESS} THEN CAST(NULLIF(cached_market_cap, '') AS numeric) END), 0),
      COALESCE(SUM(CASE WHEN lower(token_address) <> ${MINI_TOKEN_ADDRESS} THEN CAST(NULLIF(cached_volume_24h, '') AS numeric) END), 0),
      COALESCE(SUM(CASE WHEN lower(token_address) <> ${MINI_TOKEN_ADDRESS} THEN CAST(NULLIF(cached_liquidity_usd, '') AS numeric) END), 0),
      ${launchedFeesUsd},
      now()
    FROM deployed_tokens
    ON CONFLICT (day) DO UPDATE SET
      market_cap = EXCLUDED.market_cap, volume24h = EXCLUDED.volume24h,
      liquidity = EXCLUDED.liquidity, launched_fees_usd = EXCLUDED.launched_fees_usd,
      updated_at = now()`);
  // Write Stream B only when we could measure it — never clobber a good value
  // with a zero on a transient RPC failure.
  if (swapFeesWeth != null) {
    await db.execute(sql`
      INSERT INTO dashboard_daily_snapshots (day, platform_swap_fees_weth, updated_at)
      VALUES (CURRENT_DATE, ${swapFeesWeth}, now())
      ON CONFLICT (day) DO UPDATE SET platform_swap_fees_weth = ${swapFeesWeth}, updated_at = now()`);
  }
}

/**
 * GET /api/cron/refresh-market-data
 * Batch-fetches market data from DexScreener (with a GeckoTerminal fallback) for
 * all active tokens and caches it in the DB for fast leaderboard sorting and the
 * dashboard's platform-volume aggregate.
 * Protected by CRON_SECRET.
 *
 * Reliability: DexScreener does not index every Base token, and when it returns
 * no pair for a token we must NOT overwrite the last-good cached values with 0
 * (that zeroed out the platform volume total). We fall back to GeckoTerminal and
 * skip the write entirely when neither provider knows the token.
 */

type LiveMkt = {
  price: number;
  marketCap: number;
  volume24h: number;
  priceChange24h: number | null;
  liquidityUsd: number | null;
};

type DexPair = {
  chainId: string;
  baseToken?: { address?: string };
  priceUsd?: string;
  marketCap?: number;
  volume?: { h24?: number };
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
};

// DexScreener chain slugs we trust as a primary source. Chains not listed here
// (e.g. Robinhood) use GeckoTerminal as the primary instead — it indexes them.
const DEXSCREENER_SLUG: Record<number, string> = { 8453: "base" };

// GeckoTerminal multi endpoint (30 addresses/call) — fallback source for tokens
// DexScreener doesn't return. Only price/marketCap/volume are available here.
async function fetchGeckoTerminal(
  addresses: string[],
  network: string,
): Promise<Map<string, LiveMkt>> {
  const map = new Map<string, LiveMkt>();
  try {
    const res = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/${network}/tokens/multi/${addresses.join(",")}`,
      { cache: "no-store", signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) return map;
    const arr = (await res.json())?.data ?? [];
    for (const t of arr) {
      const a = t?.attributes;
      const addr = a?.address?.toLowerCase();
      if (!addr) continue;
      map.set(addr, {
        price: Number(a.price_usd) || 0,
        marketCap: Number(a.market_cap_usd ?? a.fdv_usd) || 0,
        volume24h: Number(a.volume_usd?.h24) || 0,
        priceChange24h: null,
        liquidityUsd: null,
      });
    }
  } catch {
    // GeckoTerminal unavailable — callers fall back to skipping the write.
  }
  return map;
}
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!cronSecret || !timingSafeCompare(auth ?? "", `Bearer ${cronSecret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tokens = await withDbRetry(() =>
      db
        .select({
          id: deployedTokens.id,
          tokenAddress: deployedTokens.tokenAddress,
          chainId: deployedTokens.chainId,
          pairedToken: deployedTokens.pairedToken,
          poolId: deployedTokens.poolId,
          decimals: deployedTokens.decimals,
          totalSupply: deployedTokens.totalSupply,
        })
        .from(deployedTokens)
        .where(eq(deployedTokens.isActive, true)),
    );

    if (tokens.length === 0) {
      return NextResponse.json({ success: true, updated: 0, total: 0 });
    }

    console.log(`[RefreshMarketData] Refreshing ${tokens.length} tokens`);

    // Group by chain so each group queries the right per-chain endpoints.
    const byChain = new Map<number, typeof tokens>();
    for (const t of tokens) {
      const cid = isSupportedChain(t.chainId) ? t.chainId : 8453;
      const list = byChain.get(cid);
      if (list) list.push(t);
      else byChain.set(cid, [t]);
    }

    let updated = 0;
    const batchSize = 30;

    // Coins paired against a display:"twap-usd" numeraire (Base tokenized stocks)
    // are unpriceable by DexScreener/GeckoTerminal, so derive their USD on-chain.
    // One ETH/USD fetch + a lazily-created pool reader per chain, so a WETH-only
    // fleet pays nothing here.
    let ethPriceUsd = 0;
    try {
      ethPriceUsd = await getEthPriceUsd();
    } catch {
      ethPriceUsd = 0;
    }
    const readers = new Map<number, PoolPriceReader>();
    const readerFor = (cid: number): PoolPriceReader => {
      let r = readers.get(cid);
      if (!r) {
        r = createOnChainPoolPriceReader(cid);
        readers.set(cid, r);
      }
      return r;
    };

    for (const [chainId, chainTokens] of byChain) {
      const gtSlug = getChain(chainId).geckoTerminalSlug;
      const dexSlug = DEXSCREENER_SLUG[chainId]; // undefined → GeckoTerminal-primary

      for (let i = 0; i < chainTokens.length; i += batchSize) {
        const batch = chainTokens.slice(i, i + batchSize);

        try {
          // Best pair per token from DexScreener (only when this chain is indexed
          // there). Robinhood etc. skip this and use GeckoTerminal as primary.
          const pairMap = new Map<string, DexPair>();
          if (dexSlug) {
            const res = await fetch(
              `https://api.dexscreener.com/latest/dex/tokens/${batch.map((t) => t.tokenAddress).join(",")}`,
              { cache: "no-store", signal: AbortSignal.timeout(15_000) },
            );
            if (res.ok) {
              const data = (await res.json()) as { pairs?: DexPair[] };
              for (const pair of data.pairs || []) {
                if (pair.chainId !== dexSlug) continue;
                const addr = pair.baseToken?.address?.toLowerCase();
                if (!addr) continue;
                const existing = pairMap.get(addr);
                if (!existing || (pair.liquidity?.usd || 0) > (existing.liquidity?.usd || 0)) {
                  pairMap.set(addr, pair);
                }
              }
            } else {
              console.error(`[RefreshMarketData] DexScreener ${res.status} (chain ${chainId})`);
            }
          }

          // Everything DexScreener didn't cover → GeckoTerminal (primary for
          // chains without a Dex slug; fallback otherwise). Never zero out the
          // last-good cached values for tokens neither provider knows.
          const missing = batch
            .filter((t) => !pairMap.has(t.tokenAddress.toLowerCase()))
            .map((t) => t.tokenAddress);
          const gtMap =
            missing.length > 0 ? await fetchGeckoTerminal(missing, gtSlug) : new Map();

          for (const token of batch) {
            const addr = token.tokenAddress.toLowerCase();
            const pair = pairMap.get(addr);
            const gt = gtMap.get(addr);

            // On-chain USD fallback when the aggregators can't price the pool — a
            // coin quoted in a display:"twap-usd" numeraire would otherwise cache $0.
            const aggPrice = pair ? Number(pair.priceUsd || 0) : gt ? Number(gt.price || 0) : 0;
            const numeraire = token.pairedToken ? getNumeraire(chainId, token.pairedToken) : null;
            let twapUsd: number | null = null;
            if (aggPrice <= 0 && numeraire?.display === "twap-usd" && token.poolId && ethPriceUsd > 0) {
              const out = await coinUsdViaNumeraire({
                coinAddress: token.tokenAddress,
                coinDecimals: token.decimals ?? 18,
                numeraire,
                coinPoolId: token.poolId as `0x${string}`,
                reader: readerFor(chainId),
                ethPriceUsd,
              });
              twapUsd = out?.priceUsd ?? null;
            }

            if (!pair && !gt && twapUsd === null) continue; // nothing to write

            let set: Record<string, string | Date>;
            if (twapUsd !== null) {
              const supply = Number(token.totalSupply || "1e29") / 10 ** (token.decimals ?? 18);
              set = {
                cachedPriceUsd: String(twapUsd),
                cachedMarketCap: String(Number.isFinite(supply) && supply > 0 ? twapUsd * supply : 0),
                // Volume still comes from the aggregator if it reported one (it may
                // know the pool's trades even when it can't value the quote in USD).
                cachedVolume24h: String(pair?.volume?.h24 ?? gt?.volume24h ?? 0),
                marketDataUpdatedAt: new Date(),
              };
            } else if (pair) {
              set = {
                cachedPriceUsd: pair.priceUsd || "0",
                cachedMarketCap: String(pair.marketCap || 0),
                cachedVolume24h: String(pair.volume?.h24 || 0),
                cachedPriceChange24h: String(pair.priceChange?.h24 || 0),
                cachedLiquidityUsd: String(pair.liquidity?.usd || 0),
                marketDataUpdatedAt: new Date(),
              };
            } else {
              // GeckoTerminal: price/mcap/volume only. Leave priceChange/liquidity
              // untouched (no reliable source here).
              set = {
                cachedPriceUsd: String(gt.price || 0),
                cachedMarketCap: String(gt.marketCap || 0),
                cachedVolume24h: String(gt.volume24h || 0),
                marketDataUpdatedAt: new Date(),
              };
            }

            await withDbRetry(() =>
              db.update(deployedTokens).set(set).where(eq(deployedTokens.id, token.id)),
            );
            updated++;
          }
        } catch (err) {
          console.error(`[RefreshMarketData] batch error (chain ${chainId}):`, err);
        }

        // Rate-limit pause between batches.
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    // Snapshot the platform aggregates for today (gap-free window history).
    // Never let a snapshot failure fail the market refresh itself.
    try {
      const swap = await getPlatformSwapFeeRevenue();
      await withDbRetry(() => recordDailySnapshot(swap?.weth ?? null));
    } catch (err) {
      console.error("[RefreshMarketData] Daily snapshot failed:", err);
    }

    console.log(`[RefreshMarketData] Done: ${updated}/${tokens.length} updated`);
    return NextResponse.json({ success: true, updated, total: tokens.length });
  } catch (error) {
    console.error("[RefreshMarketData] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed" },
      { status: 500 },
    );
  }
}
