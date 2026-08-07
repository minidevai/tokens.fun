import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { isGasWalletLow, SPONSOR_MIN_GAS_WEI } from "../gasWalletBalance";

// A syntactically valid (throwaway) key so getGasWalletAddress() derives an address.
const DUMMY_KEY = "0x" + "1".repeat(64);

describe("isGasWalletLow", () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY;
    process.env.TOKENS_GAS_WALLET_PRIVATE_KEY = DUMMY_KEY;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.TOKENS_GAS_WALLET_PRIVATE_KEY;
    else process.env.TOKENS_GAS_WALLET_PRIVATE_KEY = saved;
  });

  it("is LOW when the balance is below the floor", async () => {
    expect(await isGasWalletLow(8453, async () => BigInt(1))).toBe(true);
  });

  it("is NOT low when the balance is at/above the floor", async () => {
    expect(await isGasWalletLow(8453, async () => SPONSOR_MIN_GAS_WEI)).toBe(false);
    expect(await isGasWalletLow(42161, async () => SPONSOR_MIN_GAS_WEI + BigInt(1))).toBe(false);
  });

  it("fails SAFE: LOW when the balance read throws (never route a doomed sponsor)", async () => {
    expect(
      await isGasWalletLow(8453, async () => {
        throw new Error("rpc down");
      }),
    ).toBe(true);
  });

  it("is LOW when no gas wallet is configured", async () => {
    delete process.env.TOKENS_GAS_WALLET_PRIVATE_KEY;
    // Even with a fat balance, no wallet => can't sponsor.
    expect(await isGasWalletLow(8453, async () => SPONSOR_MIN_GAS_WEI * BigInt(10))).toBe(true);
  });
});
