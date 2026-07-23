import { describe, it, expect } from "vitest";
import { computeV4PoolId, type V4PoolKey } from "../verifyClankerRecipients";
import { getChain } from "@/lib/chains/registry";

const TOKEN = "0x1111111111111111111111111111111111111111";
const WETH_BASE = "0x4200000000000000000000000000000000000006";

function poolKey(hooks: string): V4PoolKey {
  return { currency0: TOKEN, currency1: WETH_BASE, fee: 8388608, tickSpacing: 200, hooks };
}

describe("computeV4PoolId", () => {
  it("is deterministic for the same key", () => {
    const h = getChain(8453).feeDynamicHook;
    expect(computeV4PoolId(poolKey(h))).toBe(computeV4PoolId(poolKey(h)));
  });

  it("produces a DIFFERENT poolId for the Base vs Robinhood hook", () => {
    // This is the bug the design doc warns about: if we used Base's hook for a
    // Robinhood pool, the derived poolId (and the chart) would be wrong.
    const baseId = computeV4PoolId(poolKey(getChain(8453).feeDynamicHook));
    const rhId = computeV4PoolId(poolKey(getChain(4663).feeDynamicHook));
    expect(baseId).not.toBe(rhId);
  });

  it("returns a 32-byte hex id", () => {
    const id = computeV4PoolId(poolKey(getChain(4663).feeDynamicHook));
    expect(id).toMatch(/^0x[0-9a-f]{64}$/i);
  });
});
