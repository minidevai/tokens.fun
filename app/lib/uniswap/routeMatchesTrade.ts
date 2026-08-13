/**
 * Does the quoted route actually trade what the user asked to trade?
 *
 * `executeBaseSwap` must never execute a different route than the one that
 * produced `minAmountOut` — the slippage floor belongs to that route, so
 * swapping the route out silently applies the wrong floor.
 *
 * The subtlety is ETH. Uniswap v4 lets a pool hold NATIVE ETH (address(0))
 * instead of WETH, and Robinhood's bridge pools do. `getBaseQuote` therefore
 * routes native ETH there, while the executor was comparing against the chain's
 * WETH unconditionally — so the guard rejected every buy and sell on every
 * non-WETH numeraire. The feature quoted correctly and never traded.
 *
 * Both spellings of ETH are accepted, but ONLY on the leg the user is actually
 * paying or receiving ETH on. Anywhere else the guard stays strict.
 */
import type { RouteHop } from "./routePlan";
import { NATIVE_CURRENCY } from "./routePlan";

const lc = (s: string) => s.toLowerCase();

/** Whether `currency` is an acceptable spelling of what the user is trading. */
function matches(currency: string, expected: string, ethLeg: boolean): boolean {
  if (lc(currency) === lc(expected)) return true;
  // Native ETH and WETH are the same asset to the user — but only where the
  // user's side of the trade IS ETH.
  return ethLeg && lc(currency) === lc(NATIVE_CURRENCY);
}

/** Null when the route is safe to execute; otherwise the user-facing reason. */
export function routeMatchesTrade(params: {
  route: readonly RouteHop[];
  actualTokenIn: string;
  actualTokenOut: string;
  isEthIn: boolean;
  isEthOut: boolean;
}): string | null {
  const { route, actualTokenIn, actualTokenOut, isEthIn, isEthOut } = params;
  if (!route || route.length === 0) {
    return "Could not determine a swap route for this token.";
  }
  if (!matches(route[0].currencyIn, actualTokenIn, isEthIn)) {
    return "Quoted route does not start at the token being sold.";
  }
  if (!matches(route[route.length - 1].currencyOut, actualTokenOut, isEthOut)) {
    return "Quoted route does not end at the token being bought.";
  }
  return null;
}
