import { describe, it, expect } from "vitest";
import { getChain } from "@/lib/chains/registry";

// The swap library (baseSwap.ts) resolves Quoter / StateView / Universal Router /
// WETH from getChain(chainId) inside each function. If any of those accidentally
// pointed at the wrong chain's contract, trades would misroute or revert. Guard
// that every per-chain swap address is DISTINCT between Base and Robinhood (Permit2
// is intentionally the same canonical address on both).
describe("per-chain swap addresses", () => {
  const base = getChain(8453);
  const rh = getChain(4663);

  it("Uniswap v4 addresses differ between Base and Robinhood", () => {
    expect(rh.uniQuoter).not.toBe(base.uniQuoter);
    expect(rh.uniStateView).not.toBe(base.uniStateView);
    expect(rh.uniUniversalRouter).not.toBe(base.uniUniversalRouter);
    expect(rh.uniPoolManager).not.toBe(base.uniPoolManager);
    expect(rh.weth).not.toBe(base.weth);
  });

  it("Permit2 is the same canonical address on both", () => {
    expect(rh.permit2).toBe(base.permit2);
  });

  it("all swap addresses are well-formed", () => {
    for (const a of [rh.uniQuoter, rh.uniStateView, rh.uniUniversalRouter, rh.weth, rh.permit2]) {
      expect(a).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
  });
});
