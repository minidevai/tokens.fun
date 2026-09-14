/**
 * USD price of a coin paired against a non-WETH numeraire, computed on-chain.
 *
 * DexScreener/GeckoTerminal cannot value a pool quoted in a tokenized stock (they
 * return an empty/zero priceUsd), which the market-data cron would otherwise cache
 * as $0 on every price/mcap screen. For a numeraire that declares `display:
 * "twap-usd"`, this derives the coin's USD from first principles:
 *
 *     coinUsd = (numeraire per coin, from the coin's own pool) × (USD per numeraire)
 *
 * Both legs fail closed (null) rather than emitting a wrong number — a mispriced
 * money screen is worse than a stale one.
 */
import { poolUnitPrice, quoteNumeraire, type PoolPriceReader } from "./numerairePrice";
import type { Numeraire } from "./numeraires";

export async function coinUsdViaNumeraire(params: {
  coinAddress: string;
  coinDecimals: number;
  /** The paired numeraire (its own pool prices it in USD via quoteNumeraire). */
  numeraire: Numeraire;
  /** The coin's own Uniswap v4 pool (coin ↔ numeraire). */
  coinPoolId: `0x${string}`;
  reader: PoolPriceReader;
  ethPriceUsd: number;
}): Promise<{ priceUsd: number } | null> {
  const { coinAddress, coinDecimals, numeraire, coinPoolId, reader, ethPriceUsd } = params;
  if (!(ethPriceUsd > 0)) return null;

  // 1) USD per whole numeraire unit (peg-checked, fail-closed inside quoteNumeraire).
  const q = await quoteNumeraire(numeraire, { reader, ethPriceUsd });
  if (!q || !(q.usdPerUnit > 0)) return null;

  // 2) Numeraire per coin, from the coin's own pool (spot is fine for display).
  let latest: bigint;
  try {
    latest = await reader.latestBlockNumber();
  } catch {
    return null;
  }
  let sqrtPriceX96: bigint | null;
  try {
    sqrtPriceX96 = await reader.sqrtPriceX96At(coinPoolId, latest);
  } catch {
    return null;
  }
  if (sqrtPriceX96 === null) return null;

  const numerairePerCoin = poolUnitPrice({
    sqrtPriceX96,
    baseAddress: coinAddress,
    baseDecimals: coinDecimals,
    quoteAddress: numeraire.address,
    quoteDecimals: numeraire.decimals,
  });
  if (numerairePerCoin === null) return null;

  const priceUsd = numerairePerCoin * q.usdPerUnit;
  return Number.isFinite(priceUsd) && priceUsd > 0 ? { priceUsd } : null;
}
