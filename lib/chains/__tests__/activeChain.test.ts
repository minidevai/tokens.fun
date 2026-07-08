import { describe, it, expect } from "vitest";
import {
  resolveActiveChainId,
  DEFAULT_CHAIN_ID,
  ACTIVE_CHAIN_STORAGE_KEY,
} from "../activeChain";

describe("resolveActiveChainId", () => {
  it("defaults to Base (8453)", () => {
    expect(DEFAULT_CHAIN_ID).toBe(8453);
  });

  it("accepts a supported chain id as number or string", () => {
    expect(resolveActiveChainId(42161)).toBe(42161);
    expect(resolveActiveChainId("42161")).toBe(42161);
    expect(resolveActiveChainId(8453)).toBe(8453);
    expect(resolveActiveChainId("8453")).toBe(8453);
  });

  it("falls back to Base for unsupported / garbage / empty input", () => {
    expect(resolveActiveChainId(1)).toBe(8453); // Ethereum not supported
    expect(resolveActiveChainId(10143)).toBe(8453); // Monad not supported
    expect(resolveActiveChainId("not-a-number")).toBe(8453);
    expect(resolveActiveChainId("")).toBe(8453);
    expect(resolveActiveChainId(null)).toBe(8453);
    expect(resolveActiveChainId(undefined)).toBe(8453);
    expect(resolveActiveChainId(NaN)).toBe(8453);
  });

  it("exposes a stable storage key", () => {
    expect(typeof ACTIVE_CHAIN_STORAGE_KEY).toBe("string");
    expect(ACTIVE_CHAIN_STORAGE_KEY.length).toBeGreaterThan(0);
  });
});
