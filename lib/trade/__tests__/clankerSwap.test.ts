import { describe, it, expect } from "vitest";
import { decodeAbiParameters, parseEther } from "viem";
import {
  buildClankerPoolKey,
  buildV4ExactInSwap,
  ARBITRUM_V4,
  CLANKER_DYNAMIC_FEE_FLAG,
} from "../clankerSwap";

const CARBT = "0x18295d386AFF852BFa64228ECdD8Ed209356A789";
const WETH = "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1";
const HOOK = "0xf7aC669593d2D9D01026Fa5B756DD5B4f7aAa8Cc";

describe("buildClankerPoolKey", () => {
  it("sorts currencies so currency0 < currency1 regardless of arg order", () => {
    const a = buildClankerPoolKey(CARBT, WETH, HOOK);
    const b = buildClankerPoolKey(WETH, CARBT, HOOK);
    // CARBT (0x182..) < WETH (0x82a..)
    expect(a.currency0.toLowerCase()).toBe(CARBT.toLowerCase());
    expect(a.currency1.toLowerCase()).toBe(WETH.toLowerCase());
    expect(b).toEqual(a); // order-independent
  });

  it("defaults to the dynamic-fee flag and tickSpacing 200, with the hook", () => {
    const k = buildClankerPoolKey(CARBT, WETH, HOOK);
    expect(k.fee).toBe(CLANKER_DYNAMIC_FEE_FLAG);
    expect(CLANKER_DYNAMIC_FEE_FLAG).toBe(0x800000);
    expect(k.tickSpacing).toBe(200);
    expect(k.hooks.toLowerCase()).toBe(HOOK.toLowerCase());
  });
});

describe("buildV4ExactInSwap (UniversalRouter V4_SWAP)", () => {
  it("emits the V4_SWAP command with SWAP_EXACT_IN_SINGLE / SETTLE_ALL / TAKE_ALL", () => {
    const poolKey = buildClankerPoolKey(CARBT, WETH, HOOK);
    const { commands, inputs } = buildV4ExactInSwap({
      poolKey,
      zeroForOne: true, // sell CARBT (currency0) for WETH
      amountIn: parseEther("1000000"),
      amountOutMinimum: BigInt(0),
    });
    expect(commands).toBe("0x10"); // V4_SWAP
    expect(inputs).toHaveLength(1);

    // inputs[0] = abi.encode(bytes actions, bytes[] params)
    const [actions, params] = decodeAbiParameters(
      [{ type: "bytes" }, { type: "bytes[]" }],
      inputs[0],
    ) as [`0x${string}`, `0x${string}`[]];
    // 0x06 SWAP_EXACT_IN_SINGLE, 0x0c SETTLE_ALL, 0x0f TAKE_ALL
    expect(actions).toBe("0x060c0f");
    expect(params).toHaveLength(3);
  });

  it("exposes verified Arbitrum Uniswap v4 addresses", () => {
    expect(ARBITRUM_V4.universalRouter.toLowerCase()).toBe(
      "0xa51afafe0263b40edaef0df8781ea9aa03e381a3",
    );
    expect(ARBITRUM_V4.quoter.toLowerCase()).toBe(
      "0x3972c00f7ed4885e145823eb7c655375d275a1c5",
    );
    expect(ARBITRUM_V4.permit2.toLowerCase()).toBe(
      "0x000000000022d473030f116ddee9f6b43ac78ba3",
    );
  });
});
