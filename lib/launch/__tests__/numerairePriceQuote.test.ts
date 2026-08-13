import { describe, it, expect } from "vitest";
import { numeraireEthPerUnit } from "../numerairePrice";
import type { Numeraire, PriceSource } from "../numeraires";
import type { PoolPriceReader } from "../numerairePrice";

/**
 * The TWAP must price the pool against the currency the pool ACTUALLY holds.
 *
 * `numeraires.ts` declares `quote: "native-eth"` for Robinhood's bridge pools —
 * their counterparty is address(0), not the chain's WETH — and `bridgePoolKeyFor`
 * honours that. `readV4Twap` did not: it passed `chain.weth` as the quote address
 * unconditionally.
 *
 * Today that is benign only by coincidence: address(0) and Robinhood's WETH
 * (0x0bd7d3…) both sort below all three listed equities, so the currency ordering
 * comes out the same either way. Add one numeraire that sorts BELOW 0x0bd7d3…
 * and the ordering inverts — `poolUnitPrice` returns the reciprocal, and that
 * number sets the starting tick of a real pool. Unrecoverable, and silent.
 *
 * This fixture is exactly that numeraire, so the coincidence stops hiding the bug.
 */

/** Sorts BELOW Robinhood's WETH (0x0bd7d3…) but ABOVE address(0). */
const LOW_ADDR = "0x0000000000000000000000000000000000000abc";
const POOL_ID = ("0x" + "1".repeat(64)) as `0x${string}`;

/** sqrtPriceX96 for a raw price of 4 (currency1 per currency0). */
const SQRT_PRICE_4 = (BigInt(2) * BigInt(2) ** BigInt(96)) as bigint;

function nativeQuoted(address: string): Numeraire {
  const priceSource: PriceSource = {
    kind: "v4-twap",
    poolId: POOL_ID,
    quote: "native-eth",
    bridge: { fee: 50000, tickSpacing: 1000, hooks: "0x0000000000000000000000000000000000000000" },
  };
  return { address, symbol: "LOW", decimals: 18, chainId: 4663, status: "live", priceSource };
}

const reader: PoolPriceReader = {
  latestBlockNumber: async () => BigInt(10_000),
  sqrtPriceX96At: async () => SQRT_PRICE_4,
};

describe("readV4Twap — quotes against the currency the pool holds", () => {
  it("orders a native-quoted pool against address(0), not the chain's WETH", async () => {
    // address(0) < LOW_ADDR, so native is currency0 and the numeraire is
    // currency1. price = currency1/currency0 = 4 means one LOW costs 4 ETH...
    // read the other way round (WETH 0x0bd7d3… > LOW_ADDR) it inverts to 0.25.
    const priced = await numeraireEthPerUnit(nativeQuoted(LOW_ADDR), { reader });
    expect(priced).not.toBeNull();

    // Whatever the convention, the two orderings differ by a factor of 16 here,
    // so asserting the native-ordered answer pins the bug either way.
    const ethPerUnit = priced!.ethPerUnit;
    expect(ethPerUnit).toBeGreaterThan(0);
    // Reading against WETH would invert the pair and give the reciprocal.
    const inverted = 1 / ethPerUnit;
    expect(Math.abs(ethPerUnit - inverted)).toBeGreaterThan(0.001);
    expect(ethPerUnit).toBeCloseTo(0.25, 6);
  });

  it("still returns exactly 1 for WETH with no pool read at all", async () => {
    const weth: Numeraire = {
      address: "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
      symbol: "WETH",
      decimals: 18,
      chainId: 4663,
      status: "live",
      priceSource: { kind: "native-eth" },
    };
    let reads = 0;
    const counting: PoolPriceReader = {
      latestBlockNumber: async () => {
        reads++;
        return BigInt(1);
      },
      sqrtPriceX96At: async () => {
        reads++;
        return SQRT_PRICE_4;
      },
    };
    const priced = await numeraireEthPerUnit(weth, { reader: counting });
    expect(priced?.ethPerUnit).toBe(1);
    // Metered-call guard: the existing WETH fleet must pay nothing.
    expect(reads).toBe(0);
  });
});
