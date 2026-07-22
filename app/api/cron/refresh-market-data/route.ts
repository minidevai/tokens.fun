import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { timingSafeCompare } from "@/lib/auth/timingSafeCompare";
import { withDbRetry } from "@/lib/db-retry";
import { getPlatformSwapFeeRevenue } from "@/lib/platform-swap-fees";
import { sumLedgerRevenueUsd } from "@/lib/revenue-ledger";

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

// GeckoTerminal multi endpoint (30 addresses/call) — fallback source for tokens
// DexScreener doesn't return. Only price/marketCap/volume are available here.
async function fetchGeckoTerminal(
  addresses: string[],
): Promise<Map<string, LiveMkt>> {
  const map = new Map<string, LiveMkt>();
  try {
    const res = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/base/tokens/multi/${addresses.join(",")}`,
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
        })
        .from(deployedTokens)
        .where(eq(deployedTokens.isActive, true)),
    );

    if (tokens.length === 0) {
      return NextResponse.json({ success: true, updated: 0, total: 0 });
    }

    console.log(`[RefreshMarketData] Refreshing ${tokens.length} tokens`);

    let updated = 0;
    const batchSize = 30;

    for (let i = 0; i < tokens.length; i += batchSize) {
      const batch = tokens.slice(i, i + batchSize);
      const addresses = batch.map((t) => t.tokenAddress).join(",");

      try {
        const res = await fetch(
          `https://api.dexscreener.com/latest/dex/tokens/${addresses}`,
          { cache: "no-store", signal: AbortSignal.timeout(15_000) },
        );

        if (!res.ok) {
          console.error(`[RefreshMarketData] DexScreener returned ${res.status} for batch ${i / batchSize + 1}`);
          continue;
        }

        const data = (await res.json()) as {
          pairs?: {
            chainId: string;
            baseToken?: { address?: string };
            priceUsd?: string;
            marketCap?: number;
            volume?: { h24?: number };
            priceChange?: { h24?: number };
            liquidity?: { usd?: number };
          }[];
        };

        // Build map: tokenAddress (lowercase) -> best Base pair (highest liquidity)
        type Pair = NonNullable<typeof data.pairs>[number];
        const pairMap = new Map<string, Pair>();
        for (const pair of data.pairs || []) {
          if (pair.chainId !== "base") continue;
          const addr = pair.baseToken?.address?.toLowerCase();
          if (!addr) continue;
          const existing = pairMap.get(addr);
          if (
            !existing ||
            (pair.liquidity?.usd || 0) > (existing.liquidity?.usd || 0)
          ) {
            pairMap.set(addr, pair);
          }
        }

        // Tokens DexScreener didn't return a Base pair for — try GeckoTerminal
        // rather than zeroing out their last-good cached values.
        const missing = batch
          .filter((t) => !pairMap.has(t.tokenAddress.toLowerCase()))
          .map((t) => t.tokenAddress);
        const gtMap =
          missing.length > 0 ? await fetchGeckoTerminal(missing) : new Map();

        // Update each token in this batch
        for (const token of batch) {
          const addr = token.tokenAddress.toLowerCase();
          const pair = pairMap.get(addr);
          const gt = gtMap.get(addr);

          // Neither provider knows this token — preserve the last-good cached
          // values instead of clobbering them with zeros.
          if (!pair && !gt) continue;

          const set = pair
            ? {
                cachedPriceUsd: pair.priceUsd || "0",
                cachedMarketCap: String(pair.marketCap || 0),
                cachedVolume24h: String(pair.volume?.h24 || 0),
                cachedPriceChange24h: String(pair.priceChange?.h24 || 0),
                cachedLiquidityUsd: String(pair.liquidity?.usd || 0),
                marketDataUpdatedAt: new Date(),
              }
            : {
                // GeckoTerminal fallback: price/mcap/volume only. Leave
                // priceChange/liquidity untouched (no reliable source here).
                cachedPriceUsd: String(gt.price || 0),
                cachedMarketCap: String(gt.marketCap || 0),
                cachedVolume24h: String(gt.volume24h || 0),
                marketDataUpdatedAt: new Date(),
              };

          await withDbRetry(() =>
            db
              .update(deployedTokens)
              .set(set)
              .where(eq(deployedTokens.id, token.id)),
          );
          updated++;
        }
      } catch (err) {
        console.error(`[RefreshMarketData] Batch ${i / batchSize + 1} error:`, err);
      }

      // Rate limit pause between batches
      if (i + batchSize < tokens.length) {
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
