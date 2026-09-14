import { describe, it, expect } from "vitest";
import { ethers } from "ethers";
import { buildSwapPlan, type RouteHop, type V4PoolKey } from "../routePlan";

/**
 * The Universal Router deployed on Robinhood chain (4663) decodes
 * `SWAP_EXACT_IN` params as a FIVE-field struct:
 *
 *   (address currencyIn,
 *    PathKey[] path,
 *    bytes <extra>,          <-- @uniswap/v4-sdk 1.25.0 does not encode this
 *    uint128 amountIn,
 *    uint128 amountOutMinimum)
 *
 * The SDK's `V4_BASE_ACTIONS_ABI_DEFINITION` emits only four fields, so the word
 * holding `amountIn` is read as the OFFSET to that extra `bytes`. A real trade
 * amount is a huge offset, lands out of bounds, and v4-periphery's calldata
 * decoder rejects it with a bare `revert(0, 0)` — no selector, ~2.1k gas, and no
 * `PoolManager.swap` call at all. That is exactly the empty revert that killed
 * every buy and sell on an equity-paired coin (tx 0xbce25fa0…).
 *
 * The expected bytes below are not a guess. They are the encoding that a real
 * `eth_call` of a two-hop ETH -> NVDA -> coin buy executed successfully against
 * that router, cross-checked against a genuine Uniswap-frontend swap on the same
 * pool (tx 0xcac3ab551398a7032e9d00da9f79a8895d9caac2147c456341dba034f806f89a,
 * status 1), whose params carry the same 5-word head and trailing empty `bytes`.
 *
 * Multi-hop only happens when a bridge pool exists, which today is Robinhood
 * only — Base and Arbitrum are WETH-only and take the single-hop `0x06` path,
 * which this does not touch. The last test pins that.
 */

const NATIVE = "0x0000000000000000000000000000000000000000";
const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const COIN = "0x52522a30831cedefab1c12d7d6f501498afbca0a";
const HOOK = "0x48b8f6ad3a1b4aa477314c9a23035b8f84dde8cc";
const WETH_BASE = "0x4200000000000000000000000000000000000006";

const AMOUNT_IN = "300000000000000";
const MIN_OUT = "1";

/** Encoding the router accepted on-chain. Any drift here is a live-trade break. */
const VERIFIED_EXACT_IN_PARAM =
  "0x0000000000000000000000000000000000000000000000000000000000000020" +
  "0000000000000000000000000000000000000000000000000000000000000000" +
  "00000000000000000000000000000000000000000000000000000000000000a0" +
  "0000000000000000000000000000000000000000000000000000000000000280" +
  "000000000000000000000000000000000000000000000000000110d9316ec000" +
  "0000000000000000000000000000000000000000000000000000000000000001" +
  "0000000000000000000000000000000000000000000000000000000000000002" +
  "0000000000000000000000000000000000000000000000000000000000000040" +
  "0000000000000000000000000000000000000000000000000000000000000100" +
  "000000000000000000000000d0601ce157db5bdc3162bbac2a2c8af5320d9eec" +
  "000000000000000000000000000000000000000000000000000000000000c350" +
  "00000000000000000000000000000000000000000000000000000000000003e8" +
  "0000000000000000000000000000000000000000000000000000000000000000" +
  "00000000000000000000000000000000000000000000000000000000000000a0" +
  "0000000000000000000000000000000000000000000000000000000000000000" +
  "00000000000000000000000052522a30831cedefab1c12d7d6f501498afbca0a" +
  "0000000000000000000000000000000000000000000000000000000000800000" +
  "00000000000000000000000000000000000000000000000000000000000000c8" +
  "00000000000000000000000048b8f6ad3a1b4aa477314c9a23035b8f84dde8cc" +
  "00000000000000000000000000000000000000000000000000000000000000a0" +
  "0000000000000000000000000000000000000000000000000000000000000000" +
  "0000000000000000000000000000000000000000000000000000000000000000";

const bridgeKey: V4PoolKey = {
  currency0: NATIVE,
  currency1: NVDA,
  fee: 50000,
  tickSpacing: 1000,
  hooks: NATIVE,
};
const coinKey: V4PoolKey = {
  currency0: COIN,
  currency1: NVDA,
  fee: 0x800000,
  tickSpacing: 200,
  hooks: HOOK,
};

const hop = (currencyIn: string, currencyOut: string, poolKey: V4PoolKey): RouteHop =>
  ({ currencyIn, currencyOut, poolKey, hookData: "0x", zeroForOne: true, poolId: "0x" }) as never;

function decodePlan(actions: string): { actionBytes: string; params: string[] } {
  const [actionBytes, params] = ethers.utils.defaultAbiCoder.decode(
    ["bytes", "bytes[]"],
    actions,
  ) as unknown as [string, string[]];
  return { actionBytes, params };
}

const twoHopPlan = () =>
  buildSwapPlan({
    hops: [hop(NATIVE, NVDA, bridgeKey), hop(NVDA, COIN, coinKey)],
    amountInWei: AMOUNT_IN,
    minAmountOutWei: MIN_OUT,
    isEthIn: true,
    isEthOut: false,
    chainId: 4663, // Robinhood router: the hand-rolled 5-field SWAP_EXACT_IN struct
  });

describe("SWAP_EXACT_IN struct layout (multi-hop)", () => {
  it("encodes the params byte-for-byte as the router accepted on-chain", () => {
    const { params } = decodePlan(twoHopPlan().actions);
    expect(params[0]).toBe(VERIFIED_EXACT_IN_PARAM);
  });

  it("gives the struct a 5-word head, so amountIn is not read as an offset", () => {
    const { params } = decodePlan(twoHopPlan().actions);
    const word = (i: number) => params[0].slice(2 + i * 64, 2 + (i + 1) * 64);
    // word0 = offset to the struct; word2 = offset to `path`, measured from the
    // struct start. 0xa0 means five head words; 0x80 is the SDK's broken four.
    expect(parseInt(word(2), 16)).toBe(0xa0);
    // The real trade amount must sit in the amountIn slot, not the offset slot.
    expect(BigInt("0x" + word(4))).toBe(BigInt(AMOUNT_IN));
  });

  it("terminates with an empty trailing bytes field", () => {
    const { params } = decodePlan(twoHopPlan().actions);
    const body = params[0].slice(2);
    // Offset in word3 must point at a zero length word inside the param.
    const off = parseInt(body.slice(3 * 64, 4 * 64), 16);
    const lengthWordAt = (1 + off / 32) * 64;
    expect(body.slice(lengthWordAt, lengthWordAt + 64)).toBe("0".repeat(64));
  });

  it("still leads with SWAP_EXACT_IN (0x07), preserving today's action order", () => {
    // Ordering was verified irrelevant once the struct is right; keeping it
    // unchanged keeps this diff to the encoding alone.
    const { actionBytes } = decodePlan(twoHopPlan().actions);
    expect(actionBytes.slice(0, 4)).toBe("0x07");
  });

  it("uses the SDK 4-field struct on Base (chainId 8453), not the 5-field Robinhood layout", () => {
    // Base's deployed Universal Router decodes the STANDARD 4-field SWAP_EXACT_IN;
    // the 5-field struct makes a hop read a zero amount → SwapAmountCannotBeZero().
    // Verified via eth_call on Base's router. (Robinhood is the inverse — see above.)
    const base = buildSwapPlan({
      hops: [hop(NATIVE, NVDA, bridgeKey), hop(NVDA, COIN, coinKey)],
      amountInWei: AMOUNT_IN,
      minAmountOutWei: MIN_OUT,
      isEthIn: true,
      isEthOut: false,
      chainId: 8453,
    });
    const { params } = decodePlan(base.actions);
    const word = (i: number) => params[0].slice(2 + i * 64, 2 + (i + 1) * 64);
    // 0x80 = four head words (SDK); 0xa0 would be the five-word Robinhood layout.
    expect(parseInt(word(2), 16)).toBe(0x80);
    expect(params[0]).not.toBe(VERIFIED_EXACT_IN_PARAM);
  });
});

describe("single-hop encoding is untouched (the existing WETH fleet)", () => {
  it("uses SWAP_EXACT_IN_SINGLE and keeps the SDK's struct", () => {
    const key: V4PoolKey = {
      currency0: WETH_BASE,
      currency1: COIN,
      fee: 0x800000,
      tickSpacing: 200,
      hooks: HOOK,
    };
    const plan = buildSwapPlan({
      hops: [hop(WETH_BASE, COIN, key)],
      amountInWei: AMOUNT_IN,
      minAmountOutWei: MIN_OUT,
      isEthIn: true,
      isEthOut: false,
    });
    const { actionBytes, params } = decodePlan(plan.actions);
    expect(actionBytes.slice(0, 4)).toBe("0x06");
    // SWAP_EXACT_IN_SINGLE is a different struct and must not gain a field:
    // struct offset + poolKey(5) + zeroForOne + amountIn + amountOutMinimum
    // + hookData offset + hookData length = 11 words.
    expect((params[0].length - 2) / 64).toBe(11);
    expect(BigInt("0x" + params[0].slice(2 + 7 * 64, 2 + 8 * 64))).toBe(BigInt(AMOUNT_IN));
  });
});
