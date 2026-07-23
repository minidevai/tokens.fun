import { describe, it, expect } from "vitest";
import {
  getChain,
  isSupportedChain,
  DEFAULT_CHAIN_ID,
  SUPPORTED_CHAIN_IDS,
} from "../registry";
import { resolveChain, chainKeyToId } from "../activeChain";

describe("chain registry", () => {
  it("defaults to Base", () => expect(DEFAULT_CHAIN_ID).toBe(8453));

  it("supports Base and Robinhood only", () =>
    expect([...SUPPORTED_CHAIN_IDS].sort((a, b) => a - b)).toEqual([4663, 8453]));

  it("resolves Robinhood addresses", () => {
    const rh = getChain(4663);
    expect(rh.key).toBe("robinhood");
    expect(rh.weth.toLowerCase()).toBe(
      "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
    );
    // Robinhood's enabled hook is the STATIC hook (the dynamic one reverts on-chain).
    expect(rh.poolHook.toLowerCase()).toBe(
      "0x48b8f6ad3a1b4aa477314c9a23035b8f84dde8cc",
    );
    expect(rh.feeType).toBe("static");
    expect(rh.geckoTerminalSlug).toBe("robinhood");
    expect(rh.explorerTokenUrl("0xabc")).toBe(
      "https://robinhoodchain.blockscout.com/token/0xabc",
    );
  });

  it("carries per-chain branding", () => {
    expect(getChain(8453).logo).toBe("/images/base.png");
    expect(getChain(4663).logo).toBe("/images/robinhood.png");
    expect(getChain(4663).label).toBe("Robinhood Chain");
  });

  it("Base hook differs from Robinhood hook, and fee types differ", () => {
    expect(getChain(8453).poolHook).not.toBe(getChain(4663).poolHook);
    expect(getChain(8453).feeType).toBe("dynamic");
    expect(getChain(4663).feeType).toBe("static");
  });

  it("shares the canonical Permit2 across chains", () =>
    expect(getChain(8453).permit2).toBe(getChain(4663).permit2));

  it("throws on unsupported chain", () => expect(() => getChain(1)).toThrow());

  it("isSupportedChain guards", () => {
    expect(isSupportedChain(4663)).toBe(true);
    expect(isSupportedChain(8453)).toBe(true);
    expect(isSupportedChain(1)).toBe(false);
  });
});

describe("activeChain helpers", () => {
  it("resolveChain clamps untrusted input to Base", () => {
    expect(resolveChain("4663").chainId).toBe(4663);
    expect(resolveChain(4663).chainId).toBe(4663);
    expect(resolveChain("999").chainId).toBe(8453);
    expect(resolveChain(undefined).chainId).toBe(8453);
    expect(resolveChain("notanumber").chainId).toBe(8453);
  });

  it("chainKeyToId maps toggle keys", () => {
    expect(chainKeyToId("robinhood")).toBe(4663);
    expect(chainKeyToId("base")).toBe(8453);
    expect(chainKeyToId(null)).toBe(8453);
  });
});
