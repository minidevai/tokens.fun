import { describe, it, expect } from "vitest";
import { bridgePoolKeyFor, buildRoute, DYNAMIC_FEE_FLAG } from "../routePlan";
import { NVDAC_BASE, USDC_BASE } from "@/lib/launch/numeraires";

const NVDAc = NVDAC_BASE;
const USDC = USDC_BASE;
const COIN = "0xcccccccccccccccccccccccccccccccccccccccc";
const ZERO = "0x0000000000000000000000000000000000000000";

// The launched coin's own pool: coin ↔ NVDAc (dynamic-fee Clanker pool).
const coinPoolKey = {
  currency0: NVDAc, // 0xb2.. < 0xcc..
  currency1: COIN,
  fee: DYNAMIC_FEE_FLAG,
  tickSpacing: 200,
  hooks: ZERO,
};

describe("USDC-quoted numeraire bridge routing", () => {
  it("resolves the NVDAc bridge to the hookless NVDAc/USDC pool", () => {
    const bridge = bridgePoolKeyFor(8453, NVDAc);
    expect(bridge).not.toBeNull();
    // USDC (0x83..) sorts before NVDAc (0xb2..)
    expect(bridge!.currency0).toBe(USDC);
    expect(bridge!.currency1).toBe(NVDAc);
    expect(bridge!.fee).toBe(9900);
    expect(bridge!.tickSpacing).toBe(99);
    // assertPoolKeyMatches inside bridgePoolKeyFor already proved it hashes to the
    // pinned NVDAC_USDC_POOL_ID — a mismatch would have thrown, not returned.
  });

  it("buys a stock-paired coin with USDC: USDC → NVDAc → coin", () => {
    const bridge = bridgePoolKeyFor(8453, NVDAc)!;
    const route = buildRoute({ currencyIn: USDC, currencyOut: COIN, coinPoolKey, bridgePoolKey: bridge, hookData: "0x" });
    expect(route).not.toBeNull();
    expect(route!.map((h) => [h.currencyIn, h.currencyOut])).toEqual([
      [USDC, NVDAc],
      [NVDAc, COIN],
    ]);
  });

  it("sells a stock-paired coin to USDC: coin → NVDAc → USDC", () => {
    const bridge = bridgePoolKeyFor(8453, NVDAc)!;
    const route = buildRoute({ currencyIn: COIN, currencyOut: USDC, coinPoolKey, bridgePoolKey: bridge, hookData: "0x" });
    expect(route).not.toBeNull();
    expect(route!.map((h) => [h.currencyIn, h.currencyOut])).toEqual([
      [COIN, NVDAc],
      [NVDAc, USDC],
    ]);
  });

  it("trades the coin against NVDAc directly in a single hop", () => {
    const route = buildRoute({ currencyIn: NVDAc, currencyOut: COIN, coinPoolKey, hookData: "0x" });
    expect(route).not.toBeNull();
    expect(route!).toHaveLength(1);
    expect(route![0].currencyIn).toBe(NVDAc);
    expect(route![0].currencyOut).toBe(COIN);
  });
});
