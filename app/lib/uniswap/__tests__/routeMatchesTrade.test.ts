import { describe, it, expect } from "vitest";
import { routeMatchesTrade } from "../routeMatchesTrade";
import type { RouteHop } from "../routePlan";

/**
 * `executeBaseSwap` refuses to sign when the quoted route does not start/end at
 * the currencies being traded — the right instinct, since executing a different
 * route than the one that produced `minAmountOut` applies the wrong slippage floor.
 *
 * But it compared the route against WETH unconditionally, while `getBaseQuote`
 * deliberately routes native ETH (address(0)) through Robinhood's native-quoted
 * bridge pools. The two disagreed, so the guard rejected EVERY buy and sell on
 * every non-WETH numeraire — the feature quoted fine and never traded.
 *
 * The guard has to accept both spellings of ETH without going slack on anything else.
 */
const NATIVE = "0x0000000000000000000000000000000000000000";
const WETH_RH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";
const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const COIN = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const OTHER = "0x1111111111111111111111111111111111111111";

const hop = (from: string, to: string): RouteHop =>
  ({ currencyIn: from, currencyOut: to, poolKey: {}, hookData: "0x", zeroForOne: true, poolId: "0x" }) as never;

describe("routeMatchesTrade", () => {
  describe("native-quoted bridges (Robinhood) — the P0 this exists to stop", () => {
    it("accepts a native-ETH route when the user is paying ETH", () => {
      // route: ETH -> NVDA -> coin. This returned an error before the fix and
      // blocked 100% of buys on all three numeraires.
      const route = [hop(NATIVE, NVDA), hop(NVDA, COIN)];
      expect(routeMatchesTrade({ route, actualTokenIn: WETH_RH, actualTokenOut: COIN, isEthIn: true, isEthOut: false })).toBeNull();
    });

    it("accepts a native-ETH route when the user is receiving ETH", () => {
      const route = [hop(COIN, NVDA), hop(NVDA, NATIVE)];
      expect(routeMatchesTrade({ route, actualTokenIn: COIN, actualTokenOut: WETH_RH, isEthIn: false, isEthOut: true })).toBeNull();
    });
  });

  describe("WETH-quoted routes (the existing fleet) still accepted", () => {
    it("accepts a WETH route on an ETH-in buy", () => {
      const route = [hop(WETH_RH, COIN)];
      expect(routeMatchesTrade({ route, actualTokenIn: WETH_RH, actualTokenOut: COIN, isEthIn: true, isEthOut: false })).toBeNull();
    });

    it("accepts a WETH route on an ETH-out sell", () => {
      const route = [hop(COIN, WETH_RH)];
      expect(routeMatchesTrade({ route, actualTokenIn: COIN, actualTokenOut: WETH_RH, isEthIn: false, isEthOut: true })).toBeNull();
    });

    it("accepts a pure ERC20 -> ERC20 route", () => {
      const route = [hop(COIN, OTHER)];
      expect(routeMatchesTrade({ route, actualTokenIn: COIN, actualTokenOut: OTHER, isEthIn: false, isEthOut: false })).toBeNull();
    });
  });

  describe("still refuses a route that trades the wrong thing", () => {
    it("rejects a route starting at a different token", () => {
      const route = [hop(OTHER, COIN)];
      const err = routeMatchesTrade({ route, actualTokenIn: WETH_RH, actualTokenOut: COIN, isEthIn: false, isEthOut: false });
      expect(err).toMatch(/does not start/i);
    });

    it("rejects a route ending at a different token", () => {
      const route = [hop(WETH_RH, OTHER)];
      const err = routeMatchesTrade({ route, actualTokenIn: WETH_RH, actualTokenOut: COIN, isEthIn: false, isEthOut: false });
      expect(err).toMatch(/does not end/i);
    });

    it("does NOT accept native ETH when the user is not trading ETH", () => {
      // Native must only be tolerated on the leg the user actually pays/receives
      // in ETH. Otherwise the guard goes slack and stops protecting anything.
      const route = [hop(NATIVE, COIN)];
      const err = routeMatchesTrade({ route, actualTokenIn: WETH_RH, actualTokenOut: COIN, isEthIn: false, isEthOut: false });
      expect(err).toMatch(/does not start/i);
    });

    it("does NOT accept a native output when the user is not receiving ETH", () => {
      const route = [hop(COIN, NATIVE)];
      const err = routeMatchesTrade({ route, actualTokenIn: COIN, actualTokenOut: WETH_RH, isEthIn: false, isEthOut: false });
      expect(err).toMatch(/does not end/i);
    });

    it("rejects an empty route", () => {
      expect(routeMatchesTrade({ route: [], actualTokenIn: COIN, actualTokenOut: OTHER, isEthIn: false, isEthOut: false })).toMatch(/route/i);
    });
  });
});
