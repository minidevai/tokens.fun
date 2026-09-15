import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ethers } from "ethers";

import { getBaseQuote } from "@/app/lib/uniswap/baseSwap";
import { poolIdFromKey, type V4PoolKey } from "@/app/lib/uniswap/routePlan";
import { NVDA_ROBINHOOD, WETH_ROBINHOOD } from "@/lib/launch/numeraires";
import { getChain } from "@/lib/chains/registry";

/**
 * getBaseQuote end-to-end, with the chain stubbed out.
 *
 * The pure route/encoding layer is covered in routePlan.test.ts. What is proven
 * HERE is the wiring: that a coin whose pool is paired against NVDA actually
 * gets a two-hop route and a multi-hop quoter call, and that a WETH-paired coin
 * still takes exactly the path it always did. Nothing here touches the network.
 */

const BASE = getChain(4663); // Robinhood — the chain non-WETH numeraires live on
const HOOK = "0x48B8F6AD3A1b4aA477314c9a23035b8F84dDe8cc"; // Robinhood static-fee hook
const DYNAMIC_FEE_FLAG = 0x800000;
// Must sort ABOVE NVDA (0xd060…) so both hops are zeroForOne and the mid-price
// arithmetic in these tests holds. 0x9999… sorts below NVDA and flips hop 2.
const COIN = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

const Q96 = ethers.BigNumber.from(2).pow(96);
/** sqrtPriceX96 for price = 4 (currency1 per currency0). */
const SQRT_PRICE_4 = Q96.mul(2);

const lc = (a: string) => a.toLowerCase();

function poolKeyOf(a: string, b: string): V4PoolKey {
  const [currency0, currency1] = lc(a) < lc(b) ? [a, b] : [b, a];
  return { currency0, currency1, fee: DYNAMIC_FEE_FLAG, tickSpacing: 200, hooks: HOOK };
}

const stateViewIface = new ethers.utils.Interface([
  "function getSlot0(bytes32 poolId) external view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) external view returns (uint128)",
]);
const erc20Iface = new ethers.utils.Interface(["function decimals() view returns (uint8)"]);

const QUOTE_EXACT_IN_SINGLE_SELECTOR = ethers.utils
  .id("quoteExactInputSingle(((address,address,uint24,int24,address),bool,uint128,bytes))")
  .slice(0, 10);
const QUOTE_EXACT_IN_SELECTOR = ethers.utils
  .id("quoteExactInput((address,(address,uint24,int24,address,bytes)[],uint128))")
  .slice(0, 10);

interface StubOpts {
  /** sqrtPriceX96 keyed by pool id (lower-case). */
  sqrtPrices: Record<string, ethers.BigNumber>;
  /** Raw amount the quoter reports for the whole route. */
  quoterAmountOut: ethers.BigNumber;
  /**
   * Raw amount the quoter reports for the BRIDGE sub-route (the impact gate quotes
   * it separately, excluding the coin pool's anti-sniper fee). A quoteExactInput*
   * call that FOLLOWS the full-route quote is the bridge quote. Defaults to
   * `quoterAmountOut` when unset.
   */
  bridgeQuoterAmountOut?: ethers.BigNumber;
  /** Simulate the multi-hop quoter reverting on-chain. */
  revertMultiHopQuote?: boolean;
}

/** Records which quoter entry point the code chose. */
const quoterCalls: string[] = [];
/** Every StateView.getSlot0 read. Alchemy bills per request — this is a cost guard. */
const slot0Reads: string[] = [];

class StubProvider extends ethers.providers.BaseProvider {
  constructor(private opts: StubOpts) {
    super({ name: "robinhood", chainId: 4663 });
  }

  async detectNetwork() {
    return { name: "robinhood", chainId: 4663 } as ethers.providers.Network;
  }

  async perform(method: string, params: any): Promise<any> {
    if (method !== "call") throw new Error(`StubProvider: unexpected ${method}`);
    const { to, data } = params.transaction;
    const selector = data.slice(0, 10);

    if (lc(to) === lc(BASE.uniStateView)) {
      if (selector === stateViewIface.getSighash("getSlot0")) {
        const [poolId] = stateViewIface.decodeFunctionData("getSlot0", data);
        slot0Reads.push(lc(poolId));
        const sqrtPrice = this.opts.sqrtPrices[lc(poolId)];
        if (!sqrtPrice) throw new Error(`no stub price for pool ${poolId}`);
        return stateViewIface.encodeFunctionResult("getSlot0", [sqrtPrice, 0, 0, 10000]);
      }
      if (selector === stateViewIface.getSighash("getLiquidity")) {
        return stateViewIface.encodeFunctionResult("getLiquidity", [
          ethers.BigNumber.from("1000000000000000000000"),
        ]);
      }
    }

    if (lc(to) === lc(BASE.uniQuoter)) {
      // A quote that follows the full-route quoteExactInput is the impact gate's
      // BRIDGE sub-route quote — answer it with bridgeQuoterAmountOut.
      const isBridgeQuote = quoterCalls.includes("quoteExactInput");
      if (selector === QUOTE_EXACT_IN_SELECTOR) {
        quoterCalls.push("quoteExactInput");
        if (this.opts.revertMultiHopQuote) throw new Error("execution reverted");
      }
      else if (selector === QUOTE_EXACT_IN_SINGLE_SELECTOR) quoterCalls.push("quoteExactInputSingle");
      else throw new Error(`unknown quoter selector ${selector}`);
      const out =
        isBridgeQuote && this.opts.bridgeQuoterAmountOut !== undefined
          ? this.opts.bridgeQuoterAmountOut
          : this.opts.quoterAmountOut;
      return ethers.utils.defaultAbiCoder.encode(["uint256", "uint256"], [out, 200000]);
    }

    if (selector === erc20Iface.getSighash("decimals")) {
      return erc20Iface.encodeFunctionResult("decimals", [18]);
    }

    throw new Error(`StubProvider: unhandled call to ${to} (${selector})`);
  }
}

function stubPoolInfoApi(coinPoolKey: V4PoolKey) {
  const poolId = poolIdFromKey(coinPoolKey);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          poolAddress: poolId,
          isOurToken: true,
          poolHook: coinPoolKey.hooks,
          poolKey: coinPoolKey,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    ),
  );
  return poolId;
}

beforeEach(() => {
  quoterCalls.length = 0;
  slot0Reads.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getBaseQuote — WETH-paired coin (the existing fleet)", () => {
  it("stays a single hop and uses quoteExactInputSingle", async () => {
    const coinPoolKey = poolKeyOf(COIN, WETH_ROBINHOOD);
    const poolId = stubPoolInfoApi(coinPoolKey);

    const provider = new StubProvider({
      sqrtPrices: { [lc(poolId)]: SQRT_PRICE_4 },
      // WETH is currency0 here (0x42… < 0x99…) so mid out = 1e18 * 4 = 4e18.
      // Report 3.8e18 → 5% below mid.
      quoterAmountOut: ethers.utils.parseEther("3.8"),
    });

    const quote = await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    expect(quote).not.toBeNull();
    expect(quote!.route.length).toBe(1);
    expect(lc(quote!.route[0].currencyIn)).toBe(lc(WETH_ROBINHOOD));
    expect(lc(quote!.route[0].currencyOut)).toBe(lc(COIN));
    expect(quoterCalls).toEqual(["quoteExactInputSingle"]);
    expect(quote!.amountOut).toBe("3.8");
    // Impact is SLIPPAGE ONLY — the pool's LP fee is discounted out of the mid
    // first. The quote is 5% below the raw mid, but 1% of that is this pool's fee
    // (the mock's slot0 lpFee is 10000 = 1%), so the real depth cost is
    // (0.99 - 0.95) / 0.99 = 4.04%. Charging the fee to "impact" is what refused
    // fresh launches during the 80%->5% anti-sniper decay.
    expect(quote!.priceImpactBps).toBe(404);
    expect(quote!.priceImpactBps!).toBeLessThan(500); // fee must not be counted
  });

  // Cost guard (CLAUDE.md, metered external services): price impact must NOT add
  // an RPC read for the entire existing WETH-paired fleet. getPoolInfoFromApi
  // already read this pool's slot0; the mid price reuses it.
  it("adds no extra getSlot0 read — the pool state is reused, not re-fetched", async () => {
    const coinPoolKey = poolKeyOf(COIN, WETH_ROBINHOOD);
    const poolId = stubPoolInfoApi(coinPoolKey);
    const provider = new StubProvider({
      sqrtPrices: { [lc(poolId)]: SQRT_PRICE_4 },
      quoterAmountOut: ethers.utils.parseEther("3.8"),
    });

    await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    expect(slot0Reads).toEqual([lc(poolId)]);
  });
});

describe("getBaseQuote — NVDA-paired coin (unbuyable before this change)", () => {
  const coinPoolKey = poolKeyOf(COIN, NVDA_ROBINHOOD);
  const NATIVE = "0x0000000000000000000000000000000000000000";
  // The REAL NVDA bridge: native-ETH quoted, 5% fee, tickSpacing 1000, no hook.
  // It must hash to the same pool id bridgePoolKeyFor derives, or the stub never
  // answers the read and the quote comes back null.
  const bridgePoolKey: V4PoolKey = {
    currency0: NATIVE,
    currency1: NVDA_ROBINHOOD,
    fee: 50000,
    tickSpacing: 1000,
    hooks: NATIVE,
  };

  function makeProvider(
    quoterAmountOut: ethers.BigNumber,
    extra: Partial<StubOpts> = {},
  ) {
    const coinPoolId = poolIdFromKey(coinPoolKey);
    const bridgePoolId = poolIdFromKey(bridgePoolKey);
    return new StubProvider({
      sqrtPrices: {
        [lc(coinPoolId)]: SQRT_PRICE_4,
        [lc(bridgePoolId)]: SQRT_PRICE_4,
      },
      quoterAmountOut,
      ...extra,
    });
  }

  it("routes ETH -> WETH -> NVDA -> coin instead of one dead hop", async () => {
    stubPoolInfoApi(coinPoolKey);
    // Both hops are zeroForOne at price 4, so mid out = 1e18 * 4 * 4 = 16e18.
    const provider = makeProvider(ethers.utils.parseEther("15.2"));

    const quote = await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    expect(quote).not.toBeNull();
    expect(quote!.route.length).toBe(2);
    // The bridge holds native ETH, so that is the route's entry currency.
    expect(lc(quote!.route[0].currencyIn)).toBe(lc(NATIVE));
    expect(lc(quote!.route[0].currencyOut)).toBe(lc(NVDA_ROBINHOOD));
    expect(lc(quote!.route[1].currencyIn)).toBe(lc(NVDA_ROBINHOOD));
    expect(lc(quote!.route[1].currencyOut)).toBe(lc(COIN));
  });

  it("prices the WHOLE route through the multi-hop quoter, plus a bridge quote for impact", async () => {
    stubPoolInfoApi(coinPoolKey);
    const provider = makeProvider(ethers.utils.parseEther("15.2"));

    const quote = await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    // The OUTPUT still comes from the full-route quoteExactInput. The trailing
    // quoteExactInputSingle is the impact gate quoting the bridge sub-route
    // (ETH→NVDA) on its own, to exclude the coin pool's anti-sniper fee.
    expect(quoterCalls).toEqual(["quoteExactInput", "quoteExactInputSingle"]);
    expect(quote!.amountOut).toBe("15.2");
  });

  it("reports the BRIDGE depth as impact, not the coin pool's anti-sniper fee", async () => {
    stubPoolInfoApi(coinPoolKey);
    // Impact is now measured over the bridge sub-route only (ETH→NVDA). Bridge in =
    // 1e18 at price 4 → mid 4e18; fee-adjusted by the bridge's 1% = 3.96e18. Report
    // 3.8e18 out of the bridge → (3.96 - 3.8)/3.96 = 4.04% of genuine bridge depth.
    // The coin pool's fee (which folded the full-route figure up during the
    // 80%→floor anti-sniper decay and refused early buys) is excluded entirely.
    const provider = makeProvider(ethers.utils.parseEther("15.2"), {
      bridgeQuoterAmountOut: ethers.utils.parseEther("3.8"),
    });

    const quote = await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    expect(quote!.priceImpactBps).toBe(404);
    expect(quote!.priceImpactBps!).toBeLessThan(500);
  });

  it("pays for exactly ONE extra getSlot0 — the bridge pool", async () => {
    stubPoolInfoApi(coinPoolKey);
    const provider = makeProvider(ethers.utils.parseEther("15.2"));

    await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    expect(slot0Reads.length).toBe(2); // coin pool (via pool-info) + bridge pool
    expect(slot0Reads).toContain(lc(poolIdFromKey(bridgePoolKey)));
  });

  it("routes coin -> NVDA -> WETH -> ETH on a sell", async () => {
    stubPoolInfoApi(coinPoolKey);
    const provider = makeProvider(ethers.utils.parseEther("0.05"));

    const quote = await getBaseQuote(provider, COIN, ethers.constants.AddressZero, "1", 18, undefined, 4663);

    expect(quote).not.toBeNull();
    expect(quote!.route.length).toBe(2);
    expect(lc(quote!.route[0].currencyIn)).toBe(lc(COIN));
    expect(lc(quote!.route[0].currencyOut)).toBe(lc(NVDA_ROBINHOOD));
    expect(lc(quote!.route[1].currencyOut)).toBe(lc(NATIVE));
  });

  it("returns null rather than a wrong price when the multi-hop quoter reverts", async () => {
    stubPoolInfoApi(coinPoolKey);
    const provider = makeProvider(ethers.utils.parseEther("15.2"), { revertMultiHopQuote: true });

    const quote = await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);
    expect(quote).toBeNull();
  });
});

describe("getBaseQuote — coin paired against an unroutable token", () => {
  // A coin recorded against a token that is neither WETH nor an allow-listed
  // numeraire has no path from ETH. Returning null here is the difference
  // between "no quote" and quoting a route we cannot actually execute.
  it("returns null instead of guessing a route", async () => {
    const UNKNOWN = "0x1234123412341234123412341234123412341234";
    const coinPoolKey = poolKeyOf(COIN, UNKNOWN);
    const poolId = stubPoolInfoApi(coinPoolKey);
    const provider = new StubProvider({
      sqrtPrices: { [lc(poolId)]: SQRT_PRICE_4 },
      quoterAmountOut: ethers.utils.parseEther("1"),
    });

    const quote = await getBaseQuote(provider, ethers.constants.AddressZero, COIN, "1", 18, undefined, 4663);

    expect(quote).toBeNull();
    expect(quoterCalls).toEqual([]);
  });
});
