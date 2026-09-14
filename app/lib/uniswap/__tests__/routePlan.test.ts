import { describe, it, expect } from "vitest";
import { ethers } from "ethers";
import { Actions, V4Planner } from "@uniswap/v4-sdk";
import { CommandType, RoutePlanner } from "@uniswap/universal-router-sdk";

import {
  ADDRESS_THIS,
  MSG_SENDER,
  assertPoolKeyMatches,
  bridgePoolKeyFor,
  buildRoute,
  buildSwapPlan,
  clankerHookData,
  exceedsPriceImpactLimit,
  fallbackGasLimit,
  midPriceOut,
  noReferrerHookData,
  poolIdFromKey,
  priceImpactBps,
  quoteRouteAtMidPrice,
  type V4PoolKey,
} from "@/app/lib/uniswap/routePlan";
import {
  NVDA_ROBINHOOD,
  NVDA_ETH_POOL_ID,
  WETH_ROBINHOOD,
  USDG_ROBINHOOD,
  USDG_ETH_POOL_ID,
} from "@/lib/launch/numeraires";

/* -------------------------------------------------------------------------- */
/*                                  Fixtures                                   */
/* -------------------------------------------------------------------------- */

const DYNAMIC_FEE_FLAG = 0x800000;
const BASE_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";
// The real NVDA bridge on Robinhood: quoted in NATIVE ETH (address(0)), fee 5%,
// tickSpacing 1000, no hook. Verified by deriving the id and matching the pool
// GeckoTerminal reports, and by the on-chain deploy receipt.
const NATIVE = "0x0000000000000000000000000000000000000000";
const NVDA_BRIDGE: V4PoolKey = {
  currency0: NATIVE,
  currency1: NVDA_ROBINHOOD,
  fee: 50000,
  tickSpacing: 1000,
  hooks: NATIVE,
};

/** A coin that sorts ABOVE WETH/NVDA (0x99…) and one that sorts BELOW (0x01…). */
const COIN_HIGH = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"; // > WETH(0x0bd7…) and > NVDA(0xd060…)
const COIN_LOW = "0x0111111111111111111111111111111111111111";

const lc = (a: string) => a.toLowerCase();

function poolKeyOf(a: string, b: string): V4PoolKey {
  const [currency0, currency1] = lc(a) < lc(b) ? [a, b] : [b, a];
  return {
    currency0,
    currency1,
    fee: DYNAMIC_FEE_FLAG,
    tickSpacing: 200,
    hooks: BASE_HOOK,
  };
}

/* -------------------------------------------------------------------------- */
/*        The LEGACY encoder, copied verbatim from baseSwap.ts pre-change      */
/*                                                                            */
/*  This is the regression oracle. Every coin live today is traded with this   */
/*  exact byte sequence; buildSwapPlan's single-hop branch must reproduce it.  */
/* -------------------------------------------------------------------------- */

function legacySingleHopPlan(opts: {
  poolKey: V4PoolKey;
  actualTokenIn: string;
  amountInWei: string;
  minAmountOut: string;
  isEthIn: boolean;
  isEthOut: boolean;
  hookData: string;
}): { commands: string; inputs: string[] } {
  const { poolKey, actualTokenIn, amountInWei, minAmountOut, isEthIn, isEthOut, hookData } = opts;

  const v4Planner = new V4Planner();
  const routePlanner = new RoutePlanner();

  const finalZeroForOne = actualTokenIn.toLowerCase() === poolKey.currency0.toLowerCase();

  const swapConfig = {
    poolKey: {
      currency0: poolKey.currency0,
      currency1: poolKey.currency1,
      fee: poolKey.fee,
      tickSpacing: poolKey.tickSpacing,
      hooks: poolKey.hooks,
    },
    zeroForOne: finalZeroForOne,
    amountIn: amountInWei,
    amountOutMinimum: minAmountOut,
    hookData: hookData,
  };

  v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [swapConfig]);

  const inputCurrency = finalZeroForOne ? poolKey.currency0 : poolKey.currency1;
  const outputCurrency = finalZeroForOne ? poolKey.currency1 : poolKey.currency0;

  const LEGACY_ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
  const LEGACY_MSG_SENDER = "0x0000000000000000000000000000000000000001";

  v4Planner.addAction(Actions.SETTLE, [inputCurrency, amountInWei, !isEthIn]);

  if (isEthOut) {
    v4Planner.addAction(Actions.TAKE, [outputCurrency, LEGACY_ADDRESS_THIS, 0]);
  } else {
    v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, minAmountOut]);
  }

  const encodedV4Actions = v4Planner.finalize();

  if (isEthIn) {
    routePlanner.addCommand(CommandType.WRAP_ETH, [LEGACY_ADDRESS_THIS, amountInWei]);
  }
  routePlanner.addCommand(CommandType.V4_SWAP, [encodedV4Actions]);
  if (isEthOut) {
    routePlanner.addCommand(CommandType.UNWRAP_WETH, [LEGACY_MSG_SENDER, minAmountOut]);
  }

  return { commands: routePlanner.commands, inputs: routePlanner.inputs };
}

/* -------------------------------------------------------------------------- */
/*                              poolIdFromKey                                  */
/* -------------------------------------------------------------------------- */

describe("poolIdFromKey", () => {
  // A v4 pool id is keccak256(abi.encode(PoolKey)). If our derivation is wrong we
  // would build a PathKey for a pool that does not exist and every NVDA-routed
  // buy would revert. Anchored on the NVDA/WETH pool verified on-chain 2026-08-12.
  it("reproduces the verified NVDA/ETH pool id", () => {
    expect(poolIdFromKey(NVDA_BRIDGE)).toBe(NVDA_ETH_POOL_ID);
  });

  it("is casing-insensitive on addresses", () => {
    const a = poolIdFromKey(poolKeyOf(WETH_ROBINHOOD, NVDA_ROBINHOOD));
    const b = poolIdFromKey(poolKeyOf(WETH_ROBINHOOD.toUpperCase().replace("0X", "0x"), NVDA_ROBINHOOD));
    expect(a).toBe(b);
  });
});

/* -------------------------------------------------------------------------- */
/*                            bridgePoolKeyFor                                 */
/* -------------------------------------------------------------------------- */

describe("assertPoolKeyMatches", () => {
  const key: V4PoolKey = NVDA_BRIDGE;

  it("accepts a key that hashes to the expected pool id", () => {
    expect(() => assertPoolKeyMatches(key, NVDA_ETH_POOL_ID, "NVDA/WETH")).not.toThrow();
  });

  it("throws when the key hashes to a different pool — never route through an unidentified pool", () => {
    const wrong = { ...key, tickSpacing: 60 };
    expect(() => assertPoolKeyMatches(wrong, NVDA_ETH_POOL_ID, "NVDA/WETH")).toThrow(/Refusing to route/);
  });

  it("compares pool ids case-insensitively", () => {
    expect(() =>
      assertPoolKeyMatches(key, NVDA_ETH_POOL_ID.toUpperCase().replace("0X", "0x"), "NVDA/WETH"),
    ).not.toThrow();
  });
});

describe("bridgePoolKeyFor", () => {
  it("returns the NVDA bridge key on Robinhood, native ETH first", () => {
    // address(0) sorts below every token, so native ETH is always currency0.
    const key = bridgePoolKeyFor(4663, NVDA_ROBINHOOD);
    expect(key).not.toBeNull();
    expect(lc(key!.currency0)).toBe(lc(NATIVE));
    expect(lc(key!.currency1)).toBe(lc(NVDA_ROBINHOOD));
    expect(key!.fee).toBe(50000);
    expect(key!.tickSpacing).toBe(1000);
    expect(lc(key!.hooks)).toBe(lc(NATIVE));
  });

  it("the returned key hashes to the pool id the numeraire registry declares", () => {
    const key = bridgePoolKeyFor(4663, NVDA_ROBINHOOD)!;
    expect(poolIdFromKey(key)).toBe(NVDA_ETH_POOL_ID);
  });

  it("returns null for WETH itself — WETH needs no bridge", () => {
    expect(bridgePoolKeyFor(4663, WETH_ROBINHOOD)).toBeNull();
  });

  it("returns null for a token that is not an allow-listed numeraire", () => {
    expect(bridgePoolKeyFor(4663, COIN_HIGH)).toBeNull();
  });

  it("returns null on a chain with no non-WETH numeraire", () => {
    // Base is WETH-only, so a Robinhood numeraire is not admissible there.
    expect(bridgePoolKeyFor(8453, NVDA_ROBINHOOD)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*                                buildRoute                                   */
/* -------------------------------------------------------------------------- */

describe("buildRoute", () => {
  const hookData = "0x";

  const cases = [
    {
      name: "WETH-paired coin (coin sorts high), ETH in → 1 hop, zeroForOne=true",
      coin: COIN_HIGH,
      numeraire: WETH_ROBINHOOD,
      currencyIn: WETH_ROBINHOOD,
      currencyOut: COIN_HIGH,
      expect: [{ in: WETH_ROBINHOOD, out: COIN_HIGH, zeroForOne: true }],
    },
    {
      name: "WETH-paired coin (coin sorts low), ETH in → 1 hop, zeroForOne=false",
      coin: COIN_LOW,
      numeraire: WETH_ROBINHOOD,
      currencyIn: WETH_ROBINHOOD,
      currencyOut: COIN_LOW,
      expect: [{ in: WETH_ROBINHOOD, out: COIN_LOW, zeroForOne: false }],
    },
    {
      name: "WETH-paired coin (coin sorts high), sell → 1 hop, zeroForOne=false",
      coin: COIN_HIGH,
      numeraire: WETH_ROBINHOOD,
      currencyIn: COIN_HIGH,
      currencyOut: WETH_ROBINHOOD,
      expect: [{ in: COIN_HIGH, out: WETH_ROBINHOOD, zeroForOne: false }],
    },
    {
      name: "WETH-paired coin (coin sorts low), sell → 1 hop, zeroForOne=true",
      coin: COIN_LOW,
      numeraire: WETH_ROBINHOOD,
      currencyIn: COIN_LOW,
      currencyOut: WETH_ROBINHOOD,
      expect: [{ in: COIN_LOW, out: WETH_ROBINHOOD, zeroForOne: true }],
    },
    {
      name: "NVDA-paired coin (coin sorts high), ETH in → 2 hops WETH→NVDA→coin",
      coin: COIN_HIGH,
      numeraire: NVDA_ROBINHOOD,
      currencyIn: NATIVE,
      currencyOut: COIN_HIGH,
      expect: [
        { in: NATIVE, out: NVDA_ROBINHOOD, zeroForOne: true },
        { in: NVDA_ROBINHOOD, out: COIN_HIGH, zeroForOne: true },
      ],
    },
    {
      name: "NVDA-paired coin (coin sorts low), ETH in → 2 hops, second hop oneForZero",
      coin: COIN_LOW,
      numeraire: NVDA_ROBINHOOD,
      currencyIn: NATIVE,
      currencyOut: COIN_LOW,
      expect: [
        { in: NATIVE, out: NVDA_ROBINHOOD, zeroForOne: true },
        { in: NVDA_ROBINHOOD, out: COIN_LOW, zeroForOne: false },
      ],
    },
    {
      name: "NVDA-paired coin (coin sorts high), sell → 2 hops coin→NVDA→WETH",
      coin: COIN_HIGH,
      numeraire: NVDA_ROBINHOOD,
      currencyIn: COIN_HIGH,
      currencyOut: NATIVE,
      expect: [
        { in: COIN_HIGH, out: NVDA_ROBINHOOD, zeroForOne: false },
        { in: NVDA_ROBINHOOD, out: NATIVE, zeroForOne: false },
      ],
    },
    {
      name: "NVDA-paired coin (coin sorts low), sell → 2 hops, first hop zeroForOne",
      coin: COIN_LOW,
      numeraire: NVDA_ROBINHOOD,
      currencyIn: COIN_LOW,
      currencyOut: NATIVE,
      expect: [
        { in: COIN_LOW, out: NVDA_ROBINHOOD, zeroForOne: true },
        { in: NVDA_ROBINHOOD, out: NATIVE, zeroForOne: false },
      ],
    },
    {
      name: "NVDA-paired coin, NVDA in → stays a single direct hop",
      coin: COIN_HIGH,
      numeraire: NVDA_ROBINHOOD,
      currencyIn: NVDA_ROBINHOOD,
      currencyOut: COIN_HIGH,
      expect: [{ in: NVDA_ROBINHOOD, out: COIN_HIGH, zeroForOne: true }],
    },
  ] as const;

  for (const c of cases) {
    it(c.name, () => {
      const coinPoolKey = poolKeyOf(c.coin, c.numeraire);
      const bridgePoolKey = lc(c.numeraire) === lc(WETH_ROBINHOOD) ? null : bridgePoolKeyFor(4663, c.numeraire);

      const route = buildRoute({
        currencyIn: c.currencyIn,
        currencyOut: c.currencyOut,
        coinPoolKey,
        bridgePoolKey,
        hookData,
      });

      expect(route).not.toBeNull();
      expect(route!.length).toBe(c.expect.length);
      route!.forEach((hop, i) => {
        expect(lc(hop.currencyIn)).toBe(lc(c.expect[i].in));
        expect(lc(hop.currencyOut)).toBe(lc(c.expect[i].out));
        expect(hop.zeroForOne).toBe(c.expect[i].zeroForOne);
        expect(hop.hookData).toBe(hookData);
      });
    });
  }

  it("lets the bridge hop carry its own hookData, proven against that exact pool", () => {
    // lib/services/buybackService.ts has traded the NVDA/WETH pool in production
    // with abi.encode(address(0), "0x") — that encoding is proven against THIS
    // pool. Base coin pools use "0x". The route must be able to carry both.
    const coinPoolKey = poolKeyOf(COIN_HIGH, NVDA_ROBINHOOD);
    const route = buildRoute({
      currencyIn: NATIVE,
      currencyOut: COIN_HIGH,
      coinPoolKey,
      bridgePoolKey: bridgePoolKeyFor(4663, NVDA_ROBINHOOD),
      hookData: "0x",
      bridgeHookData: noReferrerHookData(),
    })!;
    expect(route[0].hookData).toBe(noReferrerHookData());
    expect(route[1].hookData).toBe("0x");
  });

  it("falls back to the coin hookData when no bridge hookData is given", () => {
    const coinPoolKey = poolKeyOf(COIN_HIGH, NVDA_ROBINHOOD);
    const route = buildRoute({
      currencyIn: NATIVE,
      currencyOut: COIN_HIGH,
      coinPoolKey,
      bridgePoolKey: bridgePoolKeyFor(4663, NVDA_ROBINHOOD),
      hookData: "0x",
    })!;
    expect(route[0].hookData).toBe("0x");
  });

  it("noReferrerHookData is abi.encode(address(0), \"0x\") — the Clanker hook's no-referrer form", () => {
    expect(noReferrerHookData()).toBe(
      ethers.utils.defaultAbiCoder.encode(["address", "bytes"], [ethers.constants.AddressZero, "0x"]),
    );
  });

  it("returns null for a non-WETH-paired coin when no bridge pool is known", () => {
    const coinPoolKey = poolKeyOf(COIN_HIGH, NVDA_ROBINHOOD);
    expect(
      buildRoute({
        currencyIn: NATIVE,
        currencyOut: COIN_HIGH,
        coinPoolKey,
        bridgePoolKey: null,
        hookData,
      }),
    ).toBeNull();
  });

  it("returns null when the bridge pool does not touch the coin pool's numeraire", () => {
    const coinPoolKey = poolKeyOf(COIN_HIGH, COIN_LOW); // neither side is NVDA
    expect(
      buildRoute({
        currencyIn: NATIVE,
        currencyOut: COIN_HIGH,
        coinPoolKey,
        bridgePoolKey: bridgePoolKeyFor(4663, NVDA_ROBINHOOD),
        hookData,
      }),
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*             REGRESSION: single hop must be byte-identical to legacy         */
/* -------------------------------------------------------------------------- */

describe("buildSwapPlan — single-hop regression (protects every live coin)", () => {
  const amountInWei = ethers.utils.parseEther("0.05").toString();
  const minAmountOut = "123456789012345678";

  const matrix = [
    { name: "ETH in → coin out, coin sorts high (zeroForOne)", coin: COIN_HIGH, tokenIn: WETH_ROBINHOOD, isEthIn: true, isEthOut: false, chainId: 4663 },
    { name: "ETH in → coin out, coin sorts low (oneForZero)", coin: COIN_LOW, tokenIn: WETH_ROBINHOOD, isEthIn: true, isEthOut: false, chainId: 4663 },
    { name: "coin in → ETH out, coin sorts high", coin: COIN_HIGH, tokenIn: COIN_HIGH, isEthIn: false, isEthOut: true, chainId: 4663 },
    { name: "coin in → ETH out, coin sorts low", coin: COIN_LOW, tokenIn: COIN_LOW, isEthIn: false, isEthOut: true, chainId: 4663 },
    { name: "ERC20 (WETH) in → coin out, no wrap/unwrap", coin: COIN_HIGH, tokenIn: WETH_ROBINHOOD, isEthIn: false, isEthOut: false, chainId: 4663 },
    { name: "coin in → ERC20 (WETH) out, no wrap/unwrap", coin: COIN_HIGH, tokenIn: COIN_HIGH, isEthIn: false, isEthOut: false, chainId: 4663 },
    { name: "Robinhood hookData variant, ETH in", coin: COIN_HIGH, tokenIn: WETH_ROBINHOOD, isEthIn: true, isEthOut: false, chainId: 4663 },
  ] as const;

  for (const m of matrix) {
    it(`byte-identical to the legacy encoder: ${m.name}`, () => {
      const poolKey = poolKeyOf(m.coin, WETH_ROBINHOOD);
      const hookData = clankerHookData(m.chainId);

      const legacy = legacySingleHopPlan({
        poolKey,
        actualTokenIn: m.tokenIn,
        amountInWei,
        minAmountOut,
        isEthIn: m.isEthIn,
        isEthOut: m.isEthOut,
        hookData,
      });

      const route = buildRoute({
        currencyIn: m.tokenIn,
        currencyOut: lc(m.tokenIn) === lc(WETH_ROBINHOOD) ? m.coin : WETH_ROBINHOOD,
        coinPoolKey: poolKey,
        bridgePoolKey: null,
        hookData,
      })!;
      expect(route.length).toBe(1);

      const plan = buildSwapPlan({
        hops: route,
        amountInWei,
        minAmountOutWei: minAmountOut,
        isEthIn: m.isEthIn,
        isEthOut: m.isEthOut,
      });

      expect(plan.commands).toBe(legacy.commands);
      expect(plan.inputs).toEqual(legacy.inputs);
    });
  }

  it("clankerHookData: Base uses empty bytes, other chains use the no-referrer encoding", () => {
    expect(clankerHookData(8453)).toBe("0x");
    expect(clankerHookData(4663)).toBe(
      ethers.utils.defaultAbiCoder.encode(["address", "bytes"], [ethers.constants.AddressZero, "0x"]),
    );
  });
});

/* -------------------------------------------------------------------------- */
/*                       Multi-hop encoding (the new path)                     */
/* -------------------------------------------------------------------------- */

// @uniswap/v4-sdk V4_BASE_ACTIONS_ABI_DEFINITION[Actions.SWAP_EXACT_IN]:
//   (address currencyIn,
//    (address intermediateCurrency,uint256 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,
//    uint128 amountIn,
//    uint128 amountOutMinimum)
const PATH_KEY_STRUCT =
  "(address intermediateCurrency,uint256 fee,int24 tickSpacing,address hooks,bytes hookData)";
// Five fields, not the four @uniswap/v4-sdk encodes: the deployed Universal
// Router reads a `bytes` member third, and decoding with the SDK's shape reads
// `amountIn` as that member's offset. See `encodeExactInParams` in routePlan.ts.
const SWAP_EXACT_IN_STRUCT = `(address currencyIn,${PATH_KEY_STRUCT}[] path,bytes extra,uint128 amountIn,uint128 amountOutMinimum)`;

function decodeV4Actions(encoded: string): { actions: number[]; params: string[] } {
  const [actionsBytes, params] = ethers.utils.defaultAbiCoder.decode(["bytes", "bytes[]"], encoded);
  const hex: string = actionsBytes;
  const actions: number[] = [];
  for (let i = 2; i < hex.length; i += 2) actions.push(parseInt(hex.slice(i, i + 2), 16));
  return { actions, params };
}

describe("buildSwapPlan — multi-hop (NVDA-paired coin)", () => {
  const amountInWei = ethers.utils.parseEther("0.1").toString();
  const minAmountOutWei = "42000000000000000000";
  const hookData = clankerHookData(8453);
  const bridge = bridgePoolKeyFor(4663, NVDA_ROBINHOOD)!;
  const coinPoolKey = poolKeyOf(COIN_HIGH, NVDA_ROBINHOOD);

  const buyRoute = () =>
    buildRoute({
      currencyIn: NATIVE,
      currencyOut: COIN_HIGH,
      coinPoolKey,
      bridgePoolKey: bridge,
      hookData,
    })!;

  it("emits SWAP_EXACT_IN (7), not SWAP_EXACT_IN_SINGLE (6)", () => {
    const plan = buildSwapPlan({
      hops: buyRoute(),
      amountInWei,
      minAmountOutWei,
      isEthIn: true,
      isEthOut: false,
      chainId: 4663,    });
    const { actions } = decodeV4Actions(plan.actions);
    expect(actions).toEqual([Actions.SWAP_EXACT_IN, Actions.SETTLE, Actions.TAKE_ALL]);
  });

  it("encodes currencyIn=native ETH and a PathKey per hop, terminating at the coin", () => {
    const plan = buildSwapPlan({
      hops: buyRoute(),
      amountInWei,
      minAmountOutWei,
      isEthIn: true,
      isEthOut: false,
      chainId: 4663,    });
    const { params } = decodeV4Actions(plan.actions);
    const [decoded] = ethers.utils.defaultAbiCoder.decode([SWAP_EXACT_IN_STRUCT], params[0]);

    // Robinhood's bridge pool holds NATIVE ETH, so that is the route's first
    // currency — not the chain's WETH.
    expect(lc(decoded.currencyIn)).toBe(lc(NATIVE));
    expect(decoded.path.length).toBe(2);
    // Hop 1: native ETH -> NVDA through the bridge pool.
    expect(lc(decoded.path[0].intermediateCurrency)).toBe(lc(NVDA_ROBINHOOD));
    expect(decoded.path[0].fee.toNumber()).toBe(bridge.fee);
    expect(decoded.path[0].tickSpacing).toBe(bridge.tickSpacing);
    expect(lc(decoded.path[0].hooks)).toBe(lc(bridge.hooks));
    expect(decoded.path[0].hookData).toBe(hookData);
    // Hop 2: NVDA -> coin through the coin's own pool.
    expect(lc(decoded.path[1].intermediateCurrency)).toBe(lc(COIN_HIGH));
    expect(decoded.path[1].tickSpacing).toBe(coinPoolKey.tickSpacing);
    expect(lc(decoded.path[1].hooks)).toBe(lc(coinPoolKey.hooks));
    expect(decoded.amountIn.toString()).toBe(amountInWei);
    expect(decoded.amountOutMinimum.toString()).toBe(minAmountOutWei);
  });

  it("SETTLEs the route's first currency and TAKEs the route's last currency", () => {
    const plan = buildSwapPlan({
      hops: buyRoute(),
      amountInWei,
      minAmountOutWei,
      isEthIn: true,
      isEthOut: false,
      chainId: 4663,    });
    const { params } = decodeV4Actions(plan.actions);
    const settle = ethers.utils.defaultAbiCoder.decode(["address", "uint256", "bool"], params[1]);
    expect(lc(settle[0])).toBe(lc(NATIVE));
    expect(settle[1].toString()).toBe(amountInWei);
    expect(settle[2]).toBe(false); // payerIsUser=false: router forwards msg.value

    const take = ethers.utils.defaultAbiCoder.decode(["address", "uint256"], params[2]);
    expect(lc(take[0])).toBe(lc(COIN_HIGH));
    expect(take[1].toString()).toBe(minAmountOutWei);
  });

  it("does NOT wrap ETH on a native-quoted bridge — wrapping reverts on-chain", () => {
    const plan = buildSwapPlan({
      hops: buyRoute(),
      amountInWei,
      minAmountOutWei,
      isEthIn: true,
      isEthOut: false,
      chainId: 4663,    });
    // WRAP_ETH would produce WETH, which this pool does not hold. A real tx
    // reverted this way while eth_call on the same calldata succeeded.
    const expected = new RoutePlanner();
    expected.addCommand(CommandType.V4_SWAP, [plan.actions]);
    expect(plan.commands).toBe(expected.commands);
  });

  it("sells coin → NVDA → native ETH without an unwrap step", () => {
    const route = buildRoute({
      currencyIn: COIN_HIGH,
      currencyOut: NATIVE,
      coinPoolKey,
      bridgePoolKey: bridge,
      hookData,
    })!;
    const plan = buildSwapPlan({
      hops: route,
      amountInWei,
      minAmountOutWei,
      isEthIn: false,
      isEthOut: true,
      chainId: 4663,    });

    const { actions, params } = decodeV4Actions(plan.actions);
    // TAKE_ALL, not TAKE: with native output the proceeds go straight to the
    // user. TAKE(ADDRESS_THIS) only exists so UNWRAP_WETH has something to unwrap.
    expect(actions).toEqual([Actions.SWAP_EXACT_IN, Actions.SETTLE, Actions.TAKE_ALL]);

    const [decoded] = ethers.utils.defaultAbiCoder.decode([SWAP_EXACT_IN_STRUCT], params[0]);
    expect(lc(decoded.currencyIn)).toBe(lc(COIN_HIGH));
    expect(lc(decoded.path[0].intermediateCurrency)).toBe(lc(NVDA_ROBINHOOD));
    expect(lc(decoded.path[1].intermediateCurrency)).toBe(lc(NATIVE));

    // TAKE_ALL(currency, minAmount) — the proceeds are native ETH and go straight
    // to the user, so there is no ADDRESS_THIS hop and no unwrap.
    const take = ethers.utils.defaultAbiCoder.decode(["address", "uint256"], params[2]);
    expect(lc(take[0])).toBe(lc(NATIVE));
    expect(take[1].toString()).toBe(minAmountOutWei);

    const settle = ethers.utils.defaultAbiCoder.decode(["address", "uint256", "bool"], params[1]);
    expect(settle[2]).toBe(true); // payerIsUser=true: the seller pays the coin via Permit2

    // No UNWRAP_WETH: the bridge pool pays native ETH directly, so there is no
    // WETH for the router to unwrap.
    const expected = new RoutePlanner();
    expected.addCommand(CommandType.V4_SWAP, [plan.actions]);
    expect(plan.commands).toBe(expected.commands);
    expect(plan.inputs).toEqual(expected.inputs);
  });

  it("carries the per-chain hookData onto every hop", () => {
    const rhHookData = clankerHookData(4663);
    const route = buildRoute({
      currencyIn: NATIVE,
      currencyOut: COIN_HIGH,
      coinPoolKey,
      bridgePoolKey: bridge,
      hookData: rhHookData,
    })!;
    const plan = buildSwapPlan({
      hops: route,
      amountInWei,
      minAmountOutWei,
      isEthIn: true,
      isEthOut: false,
      chainId: 4663,    });
    const { params } = decodeV4Actions(plan.actions);
    const [decoded] = ethers.utils.defaultAbiCoder.decode([SWAP_EXACT_IN_STRUCT], params[0]);
    expect(decoded.path[0].hookData).toBe(rhHookData);
    expect(decoded.path[1].hookData).toBe(rhHookData);
  });

  it("sizes the gas fallback per hop — 800k was calibrated for ONE hop", () => {
    // executeBaseSwap falls back to a fixed gas limit whenever estimateGas
    // reverts (which it does, routinely). Reusing the single-hop 800k for a
    // two-hop route through two Clanker hooks risks out-of-gas on a real buy.
    expect(fallbackGasLimit(1)).toBe(800000);
    expect(fallbackGasLimit(2)).toBeGreaterThan(800000);
    expect(fallbackGasLimit(3)).toBeGreaterThan(fallbackGasLimit(2));
  });

  it("covers what a real two-hop Clanker swap actually consumes on Base", () => {
    // MEASURED on Base mainnet, not estimated. A NVDA-paired coin
    // (0x1901C72D6a3391B18a89B6eb5A2aA43206Fb58b5) routed ETH->WETH->NVDA->coin:
    //   buy  0xe5d0c606… gasUsed 1,317,161   (eth_estimateGas said 1,423,724)
    //   sell 0xe0a6670c… gasUsed 1,370,488   (eth_estimateGas said 1,573,115)
    // The previous 800k + 400k/hop gave 1,200,000 for two hops and reverted TWO
    // real transactions on-chain, burning the sender's gas each time. `> 800000`
    // was satisfied by 1.2M, so the old assertion could not catch this.
    const MEASURED_WORST_CASE = 1_573_115;
    expect(fallbackGasLimit(2)).toBeGreaterThanOrEqual(MEASURED_WORST_CASE);
  });

  it("blocks a catastrophic-impact fill, allows an ordinary one", () => {
    // A client-side warning is a UX hint and proves nothing (CLAUDE.md: never
    // trust the client). The refusal has to live next to the encoder, on the
    // same side of the boundary as the transaction that spends the money.
    expect(exceedsPriceImpactLimit(500, 2500)).toBe(false);
    expect(exceedsPriceImpactLimit(2499, 2500)).toBe(false);
    expect(exceedsPriceImpactLimit(2500, 2500)).toBe(false); // at the limit, not over
    expect(exceedsPriceImpactLimit(2501, 2500)).toBe(true);
    expect(exceedsPriceImpactLimit(9000, 2500)).toBe(true);
  });

  it("does NOT block when the impact is unknown — that would brick the fallback quote path", () => {
    // getBaseQuote's manual fallback legitimately reports null. Blocking on null
    // would take every coin that path serves offline, which is a bigger failure
    // than the one being prevented. Unknown is surfaced, not enforced.
    expect(exceedsPriceImpactLimit(null, 2500)).toBe(false);
  });

  it("a zero or negative limit disables the gate rather than blocking everything", () => {
    expect(exceedsPriceImpactLimit(9000, 0)).toBe(false);
  });

  it("rejects an empty route rather than encoding a no-op swap", () => {
    expect(() =>
      buildSwapPlan({ hops: [], amountInWei, minAmountOutWei, isEthIn: true, isEthOut: false }),
    ).toThrow();
  });
});

/* -------------------------------------------------------------------------- */
/*                               Price impact                                  */
/* -------------------------------------------------------------------------- */

// NVDA's active-tick depth is ~20 WETH (~$38K one side, verified 2026-08-12), so a
// two-hop buy can eat double-digit percentages. The quote MUST say so — quietly
// widening slippage would just hand the user a terrible fill without telling them.
describe("midPriceOut / quoteRouteAtMidPrice / priceImpactBps", () => {
  const Q96 = ethers.BigNumber.from(2).pow(96);
  const bridge = bridgePoolKeyFor(4663, NVDA_ROBINHOOD)!;
  const coinPoolKey = poolKeyOf(COIN_HIGH, NVDA_ROBINHOOD);
  const route = buildRoute({
    currencyIn: NATIVE,
    currencyOut: COIN_HIGH,
    coinPoolKey,
    bridgePoolKey: bridge,
    hookData: "0x",
  })!;

  it("midPriceOut at a 1:1 pool returns the input unchanged", () => {
    expect(midPriceOut(Q96, "1000000", true).toString()).toBe("1000000");
    expect(midPriceOut(Q96, "1000000", false).toString()).toBe("1000000");
  });

  it("midPriceOut applies price^1 for zeroForOne and price^-1 for oneForZero", () => {
    const sqrt = Q96.mul(2); // price = 4
    expect(midPriceOut(sqrt, "1000000", true).toString()).toBe("4000000");
    expect(midPriceOut(sqrt, "1000000", false).toString()).toBe("250000");
  });

  it("midPriceOut returns 0 for a zero price rather than dividing by zero", () => {
    expect(midPriceOut(0, "1000000", false).toString()).toBe("0");
  });

  it("quoteRouteAtMidPrice compounds every hop in the route", () => {
    const sqrtByPool = {
      [route[0].poolId]: Q96.mul(2), //  x4 on hop 1 (zeroForOne)
      [route[1].poolId]: Q96.mul(2), //  x4 on hop 2 (zeroForOne)
    };
    expect(quoteRouteAtMidPrice(route, sqrtByPool, "1000000")!.toString()).toBe("16000000");
  });

  it("quoteRouteAtMidPrice returns null when a pool's price is missing", () => {
    expect(quoteRouteAtMidPrice(route, { [route[0].poolId]: Q96 }, "1000000")).toBeNull();
  });

  it("priceImpactBps is 0 when the fill matches the mid price", () => {
    expect(priceImpactBps("1000000", "1000000")).toBe(0);
  });

  it("priceImpactBps reports the shortfall against the mid price in bps", () => {
    expect(priceImpactBps("1000000", "990000")).toBe(100); // 1%
    expect(priceImpactBps("1000000", "740000")).toBe(2600); // 26% — a $10K NVDA buy
  });

  it("priceImpactBps clamps a better-than-mid fill to 0 instead of going negative", () => {
    expect(priceImpactBps("1000000", "1010000")).toBe(0);
  });

  it("priceImpactBps is null (unknown), not 0, when the mid price is unavailable", () => {
    expect(priceImpactBps(0, "1000000")).toBeNull();
    expect(priceImpactBps(null, "1000000")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*                          USDG bridge (Robinhood)                            */
/* -------------------------------------------------------------------------- */

/**
 * USDG's real ETH bridge, recovered from the PoolManager Initialize event at
 * 0x8366a39c... on Robinhood mainnet and confirmed by re-deriving the pool id:
 * native-ETH quoted, fee 460 (0.046%), tickSpacing 9, NO hook. ~$2.17M reserve,
 * roughly 7x the NVDA bridge. Measured 0.023% slippage on a 0.1 ETH buy.
 *
 * The whole point of assertPoolKeyMatches is that a wrong fee or tickSpacing
 * silently names a DIFFERENT pool, which is empty at best and attacker-seeded
 * at worst. These tests pin the exact parameters against the reviewed id.
 */
describe("USDG bridge on Robinhood", () => {
  /**
   * Asserting `poolIdFromKey(bridgePoolKeyFor(...)) === USDG_ETH_POOL_ID` would
   * be tautological: bridgePoolKeyFor runs assertPoolKeyMatches internally and
   * THROWS on mismatch, so that expectation can only ever pass. Build the key
   * literally from the recorded parameters instead, so this checks that the
   * registry's bridge params and its poolId genuinely agree — independently of
   * the helper that is supposed to enforce it.
   */
  it("the recorded bridge parameters hash to the recorded pool id", () => {
    const [c0, c1] =
      NATIVE < USDG_ROBINHOOD ? [NATIVE, USDG_ROBINHOOD] : [USDG_ROBINHOOD, NATIVE];
    const literal: V4PoolKey = {
      currency0: c0,
      currency1: c1,
      fee: 460,
      tickSpacing: 9,
      hooks: NATIVE,
    };
    expect(poolIdFromKey(literal)).toBe(USDG_ETH_POOL_ID);
  });

  it("returns a key at all — i.e. the internal identity assertion did not throw", () => {
    expect(bridgePoolKeyFor(4663, USDG_ROBINHOOD)).not.toBeNull();
  });

  /** The fail-closed behaviour itself: a wrong parameter must refuse to route. */
  it("refuses to route when the key does not hash to the expected id", () => {
    const key = bridgePoolKeyFor(4663, USDG_ROBINHOOD) as V4PoolKey;
    expect(() =>
      assertPoolKeyMatches({ ...key, fee: 500 }, USDG_ETH_POOL_ID, "USDG bridge"),
    ).toThrow(/Refusing to route/i);
    expect(() =>
      assertPoolKeyMatches({ ...key, tickSpacing: 10 }, USDG_ETH_POOL_ID, "USDG bridge"),
    ).toThrow(/Refusing to route/i);
  });

  it("uses native ETH as the counterparty, not the chain's WETH", () => {
    const key = bridgePoolKeyFor(4663, USDG_ROBINHOOD) as V4PoolKey;
    expect([key.currency0, key.currency1]).toContain(NATIVE);
    expect([key.currency0, key.currency1]).not.toContain(WETH_ROBINHOOD.toLowerCase());
  });

  it("carries USDG's own fee and tickSpacing, not the equities'", () => {
    const key = bridgePoolKeyFor(4663, USDG_ROBINHOOD) as V4PoolKey;
    expect(key.fee).toBe(460);
    expect(key.tickSpacing).toBe(9);
    expect(key.hooks).toBe(NATIVE);
  });

  it("orders the currencies canonically", () => {
    const key = bridgePoolKeyFor(4663, USDG_ROBINHOOD) as V4PoolKey;
    expect(key.currency0.toLowerCase() < key.currency1.toLowerCase()).toBe(true);
  });

  /**
   * The reason USDG is v4-twap and not fiat-peg. A fiat-peg source returns no
   * bridge, so buildRoute finds no path and an ETH buyer simply cannot buy.
   */
  it("gives an ETH buyer a two-hop route into a USDG-paired coin", () => {
    const coin = "0x00000000000000000000000000000000000000c0";
    const bridge = bridgePoolKeyFor(4663, USDG_ROBINHOOD) as V4PoolKey;
    const coinPool: V4PoolKey = {
      currency0: coin < USDG_ROBINHOOD ? coin : USDG_ROBINHOOD,
      currency1: coin < USDG_ROBINHOOD ? USDG_ROBINHOOD : coin,
      fee: DYNAMIC_FEE_FLAG,
      tickSpacing: 200,
      hooks: "0x48b8f6ad3a1b4aa477314c9a23035b8f84dde8cc",
    };
    const route = buildRoute({
      currencyIn: NATIVE,
      currencyOut: coin,
      coinPoolKey: coinPool,
      bridgePoolKey: bridge,
      hookData: "0x",
    });
    expect(route).toHaveLength(2);
    expect(route?.[0].currencyOut.toLowerCase()).toBe(USDG_ROBINHOOD.toLowerCase());
    expect(route?.[1].currencyOut.toLowerCase()).toBe(coin.toLowerCase());
  });

  it("gives a seller the reverse two-hop route back to ETH", () => {
    const coin = "0x00000000000000000000000000000000000000c0";
    const bridge = bridgePoolKeyFor(4663, USDG_ROBINHOOD) as V4PoolKey;
    const coinPool: V4PoolKey = {
      currency0: coin < USDG_ROBINHOOD ? coin : USDG_ROBINHOOD,
      currency1: coin < USDG_ROBINHOOD ? USDG_ROBINHOOD : coin,
      fee: DYNAMIC_FEE_FLAG,
      tickSpacing: 200,
      hooks: "0x48b8f6ad3a1b4aa477314c9a23035b8f84dde8cc",
    };
    const route = buildRoute({
      currencyIn: coin,
      currencyOut: NATIVE,
      coinPoolKey: coinPool,
      bridgePoolKey: bridge,
      hookData: "0x",
    });
    expect(route).toHaveLength(2);
    expect(route?.[1].currencyOut).toBe(NATIVE);
  });
});
