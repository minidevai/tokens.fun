import { describe, it, expect } from "vitest";
import { getChain, isSupportedChain, DEFAULT_CHAIN_ID, SUPPORTED_CHAIN_IDS } from "../registry";

describe("chain registry (Base only)", () => {
  it("supports Base and nothing else", () => {
    expect(DEFAULT_CHAIN_ID).toBe(8453);
    expect([...SUPPORTED_CHAIN_IDS]).toEqual([8453]);
    expect(isSupportedChain(8453)).toBe(true);
    expect(isSupportedChain(4663)).toBe(false);
    expect(isSupportedChain(42161)).toBe(false);
    expect(() => getChain(42161)).toThrow(/Unsupported/);
  });

  it("pins Base's Clanker addresses and the dynamic hook", () => {
    const b = getChain(8453);
    expect(b.weth).toBe("0x4200000000000000000000000000000000000006");
    expect(b.poolHook.toLowerCase()).toBe("0xd60d6b218116cfd801e28f78d011a203d2b068cc");
    expect(b.feeLocker.toLowerCase()).toBe("0xf3622742b1e446d92e45e22923ef11c2fcd55d68");
    expect(b.explorerTokenUrl("0xabc")).toBe("https://basescan.org/token/0xabc");
  });
});
