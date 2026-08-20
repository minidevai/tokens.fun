/**
 * Repricing a launch curve for a non-WETH numeraire.
 *
 * THE BUG THIS EXISTS TO FIX
 * --------------------------
 * A Uniswap starting tick encodes a RAW price ratio — numeraire units per token —
 * not a dollar amount. Clanker's default (-230400) is calibrated for a numeraire
 * worth one ETH per unit, and yields ~9.87 units of the numeraire for a 100B
 * supply: ~9.87 WETH, i.e. ~$18.6K.
 *
 * Use that same tick against a numeraire worth a fraction of an ETH and the cap
 * scales by exactly that ratio. Proven on Base mainnet during development, with
 * a token worth ~1/1,446,967,679 of an ETH (a platform token, never an
 * allow-listed numeraire): coin 0x1901C72D6a3391B18a89B6eb5A2aA43206Fb58b5
 * opened at ~$0.000013 instead of ~$18.6K, and $0.0013 of the pair bought 76% of
 * its supply.
 *
 * The pre-existing `decimals !== 18` guard could never catch this — that token
 * *was* 18 decimals, as are NVDA/TSLA/COIN. Decimals were never the risk. Value is.
 *
 * THE FIX
 * -------
 * Scale the target market cap by the numeraire's worth, then translate the whole
 * position curve by the resulting tick delta. Translating (rather than rebuilding)
 * keeps the curve's shape — every position's width and liquidity weight — exactly
 * as the WETH launch has it; only where it starts moves.
 *
 * Everything here is derived from a PRICE RATIO (ETH per numeraire unit), never
 * from a USD figure. WETH is 1 by definition, so it yields delta 0 and a
 * byte-identical launch.
 *
 * NOTE: this module has no ETH/USD dependency, but the launch as a whole now
 * does for a numeraire that declares a `peg` (USDG). `priceNumeraireChecked`
 * in numerairePrice.ts fetches ETH/USD to evaluate the peg bound before the
 * ratio ever reaches this file. WETH and the unpegged numeraires are unaffected
 * and still cost no feed call. If both public price sources are down, a pegged
 * launch fails closed before minting rather than opening at an unchecked tick.
 */

/** Clanker's default starting tick — calibrated for a 1-ETH-per-unit numeraire. */
export const CLANKER_DEFAULT_START_TICK = -230400;

/** Tick spacing Clanker uses for its v4 pools. */
export const DEFAULT_TICK_SPACING = 200;

/** Uniswap v4 tick bounds. Outside these a pool cannot be initialised. */
const MIN_TICK = -887272;
const MAX_TICK = 887272;

/** The launched token's decimals. Clanker/DERC20 launches are always 18. */
const TOKEN_DECIMALS = 18;

export interface PoolPosition {
  tickLower: number;
  tickUpper: number;
  positionBps: number;
}

/**
 * Market cap (in whole numeraire units) that `tick` encodes, for a 100B supply.
 *
 * Inverse of the SDK's `getTickFromMarketCapStable`, whose forward form is
 * `price = marketCap / 10 ** (29 - decimals)`.
 */
export function marketCapAtTick(tick: number, numeraireDecimals: number): number {
  return Math.pow(1.0001, tick) * Math.pow(10, 29 - numeraireDecimals);
}

/** Forward direction, matching `getTickFromMarketCapStable` including its floor. */
function tickForMarketCap(
  marketCap: number,
  numeraireDecimals: number,
  tickSpacing: number,
): number {
  const price = marketCap / Math.pow(10, 29 - numeraireDecimals);
  const rawTick = Math.log(price) / Math.log(1.0001);
  return Math.floor(rawTick / tickSpacing) * tickSpacing;
}

/**
 * The starting tick for a numeraire worth `ethPerNumeraireUnit` ETH per unit,
 * such that the launch opens at the same market cap a WETH launch does today.
 *
 * Throws rather than defaulting on an unusable price: silently falling back to
 * the default tick is precisely how a launch shipped at $0.000013.
 */
export function startingTickForRatio(
  ethPerNumeraireUnit: number,
  numeraireDecimals: number = TOKEN_DECIMALS,
  tickSpacing: number = DEFAULT_TICK_SPACING,
): number {
  if (
    typeof ethPerNumeraireUnit !== "number" ||
    !Number.isFinite(ethPerNumeraireUnit) ||
    ethPerNumeraireUnit <= 0
  ) {
    throw new Error(
      `Cannot price a launch: ethPerNumeraireUnit must be a positive finite number, got ${ethPerNumeraireUnit}`,
    );
  }

  // WETH short-circuit: identical decimals and a ratio of exactly 1 must return
  // the untouched default, so the existing fleet's config stays byte-identical
  // rather than merely arithmetically equal.
  if (ethPerNumeraireUnit === 1 && numeraireDecimals === TOKEN_DECIMALS) {
    return CLANKER_DEFAULT_START_TICK;
  }

  // What a WETH launch opens at, expressed in ETH.
  const targetCapInEth = marketCapAtTick(CLANKER_DEFAULT_START_TICK, TOKEN_DECIMALS);
  // The same value, denominated in the numeraire.
  const targetCapInNumeraire = targetCapInEth / ethPerNumeraireUnit;

  const tick = tickForMarketCap(targetCapInNumeraire, numeraireDecimals, tickSpacing);
  if (!Number.isFinite(tick) || tick <= MIN_TICK || tick >= MAX_TICK) {
    throw new Error(
      `Numeraire is priced such that the launch tick (${tick}) falls outside Uniswap's tick range ` +
        `[${MIN_TICK}, ${MAX_TICK}]. It cannot be used as a numeraire at this price.`,
    );
  }
  return tick;
}

/**
 * Translate every position by `delta`, preserving width and liquidity weight.
 *
 * The SDK refuses positions whose bounds are not tickSpacing multiples, so a
 * misaligned delta is rejected here rather than at deploy time.
 */
export function shiftPositions(
  positions: ReadonlyArray<PoolPosition>,
  delta: number,
  tickSpacing: number = DEFAULT_TICK_SPACING,
): PoolPosition[] {
  if (!Number.isInteger(delta)) {
    throw new Error(`shiftPositions: delta must be an integer, got ${delta}`);
  }
  if (delta % tickSpacing !== 0) {
    throw new Error(
      `shiftPositions: delta ${delta} is not a multiple of tickSpacing ${tickSpacing}; ` +
        `shifted positions would not be aligned and the SDK would reject them.`,
    );
  }
  return positions.map((p) => {
    const tickLower = p.tickLower + delta;
    const tickUpper = p.tickUpper + delta;
    if (tickLower <= MIN_TICK || tickUpper >= MAX_TICK) {
      throw new Error(
        `shiftPositions: shifted position [${tickLower}, ${tickUpper}] falls outside Uniswap's tick range.`,
      );
    }
    return { tickLower, tickUpper, positionBps: p.positionBps };
  });
}

export interface RepricedLaunch {
  tickIfToken0IsClanker: number;
  positions: PoolPosition[];
}

/**
 * The starting tick and position curve for a launch against a numeraire worth
 * `ethPerNumeraireUnit` ETH per unit.
 *
 * WETH (ratio 1) returns the default tick and the positions unchanged, so the
 * existing launch path is untouched.
 */
export function repriceForNumeraire(params: {
  ethPerNumeraireUnit: number;
  positions: ReadonlyArray<PoolPosition>;
  numeraireDecimals?: number;
  tickSpacing?: number;
}): RepricedLaunch {
  const {
    ethPerNumeraireUnit,
    positions,
    numeraireDecimals = TOKEN_DECIMALS,
    tickSpacing = DEFAULT_TICK_SPACING,
  } = params;

  const tick = startingTickForRatio(ethPerNumeraireUnit, numeraireDecimals, tickSpacing);
  const delta = tick - CLANKER_DEFAULT_START_TICK;

  return {
    tickIfToken0IsClanker: tick,
    // `delta === 0` returns the array mapped 1:1 — deep-equal to the input, which
    // is what the WETH byte-identity regression test asserts.
    positions: shiftPositions(positions, delta, tickSpacing),
  };
}
