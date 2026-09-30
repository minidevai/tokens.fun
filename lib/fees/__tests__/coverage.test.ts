import { describe, it, expect } from "vitest";
import { findCoverageGaps } from "../coverage";
import { CLANKER_FEE_CHAINS, type ClankerChainFeeConfig } from "../config";
import { getChain, SUPPORTED_CHAIN_IDS } from "@/lib/chains/registry";

const FL = "0x" + "f1".repeat(20);
const LP_OLD = "0x" + "a1".repeat(20);
const LP_NEW = "0x" + "a2".repeat(20);
const cfg = (chainId: number, over: Partial<ClankerChainFeeConfig> = {}): ClankerChainFeeConfig => ({
  chainId, feeLocker: FL, lockers: [LP_OLD, LP_NEW], startBlock: BigInt(1), chunkSize: BigInt(10), confirmations: BigInt(1), ...over,
});
// Registry addresses are checksummed; coverage must compare case-insensitively.
const reg = (chainId: number) => ({ chainId, feeLocker: FL.toUpperCase().replace("0X", "0x"), clankerLocker: LP_NEW.toUpperCase().replace("0X", "0x") });

describe("findCoverageGaps", () => {
  it("returns nothing when every chain, FeeLocker and deployed locker is configured", () => {
    expect(findCoverageGaps({
      registry: [reg(8453), reg(4663)],
      feeChains: [cfg(8453), cfg(4663)],
      deployedLockers: [{ chainId: 8453, locker: LP_OLD.toUpperCase().replace("0X", "0x") }, { chainId: 4663, locker: LP_NEW }],
    })).toEqual([]);
  });

  it("flags a registry chain with no CLANKER_FEE_CHAINS entry", () => {
    const gaps = findCoverageGaps({ registry: [reg(8453), reg(10)], feeChains: [cfg(8453)], deployedLockers: [] });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/chain 10/);
  });

  it("flags a FeeLocker mismatch and a registry LP locker missing from cfg.lockers", () => {
    const gaps = findCoverageGaps({
      registry: [{ chainId: 8453, feeLocker: "0x" + "99".repeat(20), clankerLocker: "0x" + "98".repeat(20) }],
      feeChains: [cfg(8453)], deployedLockers: [],
    });
    expect(gaps).toHaveLength(2);
    expect(gaps.join("\n")).toMatch(/feeLocker/);
    expect(gaps.join("\n")).toMatch(/0x9898/);
  });

  it("flags a deployed token's locker that no config covers, and a deployed chain with no config", () => {
    const gaps = findCoverageGaps({
      registry: [reg(8453)], feeChains: [cfg(8453)],
      deployedLockers: [{ chainId: 8453, locker: "0x" + "77".repeat(20) }, { chainId: 999, locker: LP_NEW }],
    });
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toMatch(/0x7777/);
    expect(gaps[1]).toMatch(/chain 999/);
  });

  it("the real chain registry is fully covered by CLANKER_FEE_CHAINS", () => {
    expect(findCoverageGaps({ registry: SUPPORTED_CHAIN_IDS.map((id) => getChain(id)), feeChains: CLANKER_FEE_CHAINS, deployedLockers: [] })).toEqual([]);
  });
});
