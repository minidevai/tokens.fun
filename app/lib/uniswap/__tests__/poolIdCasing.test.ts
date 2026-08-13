import { describe, it, expect } from "vitest";
import { poolIdFromKey, buildRoute, type V4PoolKey } from "../routePlan";
import { getChain } from "@/lib/chains/registry";

/**
 * A pool key must hash from the ADDRESS, never from its capitalisation.
 *
 * `lib/chains/registry.ts` shipped Base's hook as
 * `0xd60D6b218116cfd801e28f78d011a203d2b068cc` — the right address with an
 * invalid EIP-55 checksum. ethers' ABI coder rejects mixed-case addresses whose
 * checksum does not verify, so `poolIdFromKey` threw on it. That string is
 * persisted into `deployed_tokens.pool_hook` by the sponsored and client launch
 * paths, so fixing the constant does NOT fix rows already written.
 *
 * While the throw sat inside a try/catch it was invisible; once `poolIdFromKey`
 * moved into `getBaseQuote`'s main body the throw escaped and the quote came back
 * null — every affected Base coin rendering "No liquidity pool found for this
 * token". Hashing must be case-insensitive so a stored casing can never brick
 * trading again.
 */
const BAD_CASE = "0xd60D6b218116cfd801e28f78d011a203d2b068cc"; // invalid checksum
const GOOD_CASE = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc"; // valid EIP-55
const WETH = "0x4200000000000000000000000000000000000006";
const COIN = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const keyWith = (hooks: string): V4PoolKey => ({
  currency0: WETH,
  currency1: COIN,
  fee: 0x800000,
  tickSpacing: 200,
  hooks,
});

describe("poolIdFromKey — casing must not affect the hash", () => {
  it("does not throw on an address with an invalid checksum", () => {
    expect(() => poolIdFromKey(keyWith(BAD_CASE))).not.toThrow();
  });

  it("hashes the badly-cased hook to the same pool id as the correct casing", () => {
    expect(poolIdFromKey(keyWith(BAD_CASE))).toBe(poolIdFromKey(keyWith(GOOD_CASE)));
  });

  it("is insensitive to casing on the currencies too", () => {
    const upper: V4PoolKey = {
      ...keyWith(GOOD_CASE),
      currency0: WETH.toUpperCase().replace("0X", "0x"),
      currency1: COIN.toUpperCase().replace("0X", "0x"),
    };
    expect(poolIdFromKey(upper)).toBe(poolIdFromKey(keyWith(GOOD_CASE)));
  });

  it("buildRoute survives a badly-cased hook — the quote must not go null", () => {
    // This is the user-visible failure: a thrown checksum error inside
    // getBaseQuote surfaces as "No liquidity pool found for this token."
    const route = buildRoute({
      currencyIn: WETH,
      currencyOut: COIN,
      coinPoolKey: keyWith(BAD_CASE),
      bridgePoolKey: null,
      hookData: "0x",
    });
    expect(route).not.toBeNull();
    expect(route).toHaveLength(1);
  });
});

describe("the chain registry itself", () => {
  it("stores every pool hook with a checksum ethers will accept", () => {
    // Root cause, not just the symptom: a bad constant keeps writing bad rows.
    const { ethers } = require("ethers") as typeof import("ethers");
    for (const chainId of [8453, 4663, 42161]) {
      const hook = getChain(chainId).poolHook;
      expect(() => ethers.utils.getAddress(hook)).not.toThrow();
    }
  });
});
