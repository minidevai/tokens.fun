import { describe, it, expect } from "vitest";
import { SUPPORTED_CHAIN_IDS, getChain } from "@/lib/chains/registry";
import { chainLabel } from "@/lib/chains/chainLabel";

/**
 * A supported chain must never render as "Unknown".
 *
 * CoinDetailsPage hardcoded 8453/4663/10143 and fell through to "Unknown", so
 * every Arbitrum coin displayed "Unknown" even though the registry has known
 * about Arbitrum all along.
 */
describe("chainLabel", () => {
  it("names every supported chain", () => {
    for (const id of SUPPORTED_CHAIN_IDS) {
      expect(chainLabel(id)).toBe(getChain(id).label);
      expect(chainLabel(id)).not.toMatch(/unknown/i);
    }
  });

  it("names Arbitrum, which used to read Unknown", () => {
    expect(chainLabel(42161)).toBe("Arbitrum");
  });

  it("names Base and Robinhood", () => {
    expect(chainLabel(8453)).toBe("Base");
    expect(chainLabel(4663)).toBe("Robinhood Chain");
  });

  it("falls back to Unknown only for a chain we genuinely do not support", () => {
    expect(chainLabel(999999)).toBe("Unknown");
    expect(chainLabel(undefined)).toBe("Unknown");
  });
});
