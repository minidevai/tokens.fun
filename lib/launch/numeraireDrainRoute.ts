/**
 * The route that converts a non-WETH numeraire (a Base tokenized stock like
 * NVDAc) into native ETH, for the buyback fee sweep.
 *
 * A stock-paired coin's fees are converted by Clanker into the PAIRED token, so
 * the buyback wallet's share lands as NVDAc, not WETH. `feeSweepService` drains it
 * to ETH through the SAME pools a user's sell uses — numeraire → USDC (bridge) →
 * ETH (on-ramp) — then wraps the proceeds to WETH for the existing forward.
 *
 * Pure (no db, no signer, no network) so the route shape is unit-tested: this is
 * money movement, and a wrong hop would swap fees into the wrong pool.
 */
import {
  bridgePoolKeyFor,
  ethUsdcOnRampPoolKey,
  noReferrerHookData,
  poolIdFromKey,
  NATIVE_CURRENCY,
  type RouteHop,
  type V4PoolKey,
} from "@/app/lib/uniswap/routePlan";
import { usdcAddressFor, type Numeraire } from "@/lib/launch/numeraires";

/** One hop of a numeraire drain: `currencyIn` → the pool's other side. */
function drainHop(key: V4PoolKey, currencyIn: string, hookData: string): RouteHop {
  const zeroForOne = currencyIn.toLowerCase() === key.currency0.toLowerCase();
  return {
    poolKey: key,
    currencyIn,
    currencyOut: zeroForOne ? key.currency1 : key.currency0,
    zeroForOne,
    hookData,
    poolId: poolIdFromKey(key),
  };
}

/**
 * The route to drain `numeraire` to native ETH, or null if the pools aren't
 * configured for this chain. USDC-quoted numeraires (Base stocks) go
 * numeraire → USDC (bridge) → ETH (on-ramp). Fails closed if the hops don't chain
 * to native ETH, so the sweep never encodes a swap that lands somewhere else.
 */
export function numeraireDrainRoute(chainId: number, numeraire: Numeraire): RouteHop[] | null {
  const bridge = bridgePoolKeyFor(chainId, numeraire.address);
  const onRamp = ethUsdcOnRampPoolKey(chainId);
  const usdc = usdcAddressFor(chainId);
  if (!bridge || !onRamp || !usdc) return null;

  const bridgeHop = drainHop(bridge, numeraire.address, noReferrerHookData());
  if (bridgeHop.currencyOut.toLowerCase() !== usdc.toLowerCase()) return null;
  const onRampHop = drainHop(onRamp, usdc, "0x");
  if (onRampHop.currencyOut.toLowerCase() !== NATIVE_CURRENCY.toLowerCase()) return null;
  return [bridgeHop, onRampHop];
}
