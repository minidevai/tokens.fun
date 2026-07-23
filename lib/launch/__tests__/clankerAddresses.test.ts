import { describe, it, expect } from "vitest";
import { getChain } from "@/lib/chains/registry";

// clankerFees + clankerAdmin resolve feeLocker / clankerLocker / clankerVault from
// getChain(chainId). A Base/Robinhood mixup would claim from the wrong FeeLocker or
// claim the wrong chain's vault, so guard that each is DISTINCT between chains.
describe("per-chain Clanker admin/fee addresses", () => {
  const base = getChain(8453);
  const rh = getChain(4663);

  it("feeLocker / clankerLocker / clankerVault differ between Base and Robinhood", () => {
    expect(rh.feeLocker).not.toBe(base.feeLocker);
    expect(rh.clankerLocker).not.toBe(base.clankerLocker);
    expect(rh.clankerVault).not.toBe(base.clankerVault);
  });

  it("all admin addresses are well-formed", () => {
    for (const a of [rh.feeLocker, rh.clankerLocker, rh.clankerVault]) {
      expect(a).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
  });
});
