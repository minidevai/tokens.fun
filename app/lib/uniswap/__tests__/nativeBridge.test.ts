import { describe, it, expect } from "vitest";
import { bridgePoolKeyFor, buildRoute, buildSwapPlan, poolIdFromKey } from "../routePlan";
import {
  NVDA_ROBINHOOD,
  TSLA_ROBINHOOD,
  COIN_ROBINHOOD,
  NVDA_ETH_POOL_ID,
  WETH_BASE,
  getNumeraire,
} from "@/lib/launch/numeraires";

const ROBINHOOD = 4663;
const BASE = 8453;
const NATIVE = "0x0000000000000000000000000000000000000000";
const COIN = "0xcccccccccccccccccccccccccccccccccccccccc";

/**
 * Robinhood's v4 bridge pools are quoted in NATIVE ETH (address(0)), not in the
 * chain's WETH. Two things follow, and both were verified on-chain:
 *
 *  - the bridge pool key must use address(0), or it hashes to a pool that does
 *    not exist (I derived the wrong id this way before reading the deploy receipt);
 *  - the swap plan must NOT emit WRAP_ETH, because wrapping produces a currency
 *    the pool does not contain. That is exactly why a real transaction reverted
 *    while `eth_call` on the same calldata succeeded.
 */
describe("native-ETH bridge pools (Robinhood)", () => {
  describe("bridgePoolKeyFor", () => {
    it.each([
      ["NVDA", NVDA_ROBINHOOD],
      ["TSLA", TSLA_ROBINHOOD],
      ["COIN", COIN_ROBINHOOD],
    ])("builds a native-ETH key for %s that hashes to the registry pool id", (_s, addr) => {
      const key = bridgePoolKeyFor(ROBINHOOD, addr)!;
      expect(key).not.toBeNull();
      // address(0) sorts below every token, so native ETH is always currency0.
      expect(key.currency0).toBe(NATIVE);
      expect(key.currency1).toBe(addr);
      expect(key.fee).toBe(50000);
      expect(key.tickSpacing).toBe(1000);
      expect(key.hooks).toBe(NATIVE);
      // The key must identify the pool the registry prices through, or route and
      // price disagree. bridgePoolKeyFor asserts this internally too.
      const expected = getNumeraire(ROBINHOOD, addr)!.priceSource as { poolId: string };
      expect(poolIdFromKey(key).toLowerCase()).toBe(expected.poolId.toLowerCase());
    });

    it("matches the NVDA pool id measured on-chain", () => {
      expect(poolIdFromKey(bridgePoolKeyFor(ROBINHOOD, NVDA_ROBINHOOD)!).toLowerCase()).toBe(
        NVDA_ETH_POOL_ID.toLowerCase(),
      );
    });

    it("returns null for WETH — a WETH-paired coin needs no bridge", () => {
      expect(bridgePoolKeyFor(BASE, WETH_BASE)).toBeNull();
    });

    it("returns null for a numeraire that is not allow-listed on that chain", () => {
      expect(bridgePoolKeyFor(BASE, NVDA_ROBINHOOD)).toBeNull();
    });
  });

  describe("buildSwapPlan — native input must not be wrapped", () => {
    const coinPoolKey = {
      currency0: COIN < NVDA_ROBINHOOD ? COIN : NVDA_ROBINHOOD,
      currency1: COIN < NVDA_ROBINHOOD ? NVDA_ROBINHOOD : COIN,
      fee: 0x800000,
      tickSpacing: 200,
      hooks: "0x48b8f6ad3a1b4aa477314c9a23035b8f84dde8cc",
    } as never;

    const hops = () =>
      buildRoute({
        currencyIn: NATIVE,
        currencyOut: COIN,
        coinPoolKey,
        bridgePoolKey: bridgePoolKeyFor(ROBINHOOD, NVDA_ROBINHOOD),
        hookData: "0x",
      })!;

    it("routes native ETH -> NVDA -> coin in two hops", () => {
      const r = hops();
      expect(r).toHaveLength(2);
      expect(r[0].currencyIn).toBe(NATIVE);
      expect(r[0].currencyOut).toBe(NVDA_ROBINHOOD);
      expect(r[1].currencyOut).toBe(COIN);
    });

    it("emits NO WRAP_ETH command when the input currency is native", () => {
      // 0x0b is WRAP_ETH. Its presence here is the bug that reverted on-chain.
      const plan = buildSwapPlan({
        hops: hops(),
        amountInWei: "1000",
        minAmountOutWei: "1",
        isEthIn: true,
        isEthOut: false,
      });
      expect(plan.commands.toLowerCase()).not.toContain("0b");
      expect(plan.commands.toLowerCase()).toBe("0x10"); // V4_SWAP only
    });

    it("still wraps for a WETH-quoted bridge, so Base is unchanged", () => {
      // Base's bridge is WETH-quoted; wrapping there is correct and must remain.
      const wethIn = "0x4200000000000000000000000000000000000006";
      const plan = buildSwapPlan({
        hops: [
          {
            currencyIn: wethIn,
            currencyOut: COIN,
            poolKey: coinPoolKey,
            hookData: "0x",
            zeroForOne: true,
            poolId: "0x",
          } as never,
        ],
        amountInWei: "1000",
        minAmountOutWei: "1",
        isEthIn: true,
        isEthOut: false,
      });
      expect(plan.commands.toLowerCase()).toContain("0b");
    });
  });
});
