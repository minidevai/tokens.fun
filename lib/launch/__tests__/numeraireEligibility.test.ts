import { describe, it, expect } from "vitest";
import { assertNumeraireUsable, type NumeraireChecks } from "../numeraireEligibility";
import { NVDA_ROBINHOOD, WETH_ROBINHOOD } from "../numeraires";

const okChecks = (over: Partial<NumeraireChecks> = {}): NumeraireChecks => ({
  decimals: async () => 18,
  isPaused: async () => false,
  poolInitialized: async () => true,
  ...over,
});

describe("assertNumeraireUsable", () => {
  it("resolves for a healthy numeraire", async () => {
    const n = await assertNumeraireUsable(4663, NVDA_ROBINHOOD, okChecks());
    expect(n.symbol).toBe("NVDA");
  });

  it("fails closed on a decimals mismatch", async () => {
    await expect(
      assertNumeraireUsable(4663, NVDA_ROBINHOOD, okChecks({ decimals: async () => 8 })),
    ).rejects.toThrow(/decimals changed/i);
  });

  it("fails closed when paused", async () => {
    await expect(
      assertNumeraireUsable(4663, NVDA_ROBINHOOD, okChecks({ isPaused: async () => true })),
    ).rejects.toThrow(/paused/i);
  });

  it("fails closed when the price/bridge pool is not initialized", async () => {
    await expect(
      assertNumeraireUsable(4663, NVDA_ROBINHOOD, okChecks({ poolInitialized: async () => false })),
    ).rejects.toThrow(/unavailable/i);
  });

  it("short-circuits WETH with zero on-chain reads", async () => {
    const exploding: NumeraireChecks = {
      decimals: async () => { throw new Error("must not read"); },
      isPaused: async () => { throw new Error("must not read"); },
      poolInitialized: async () => { throw new Error("must not read"); },
    };
    const n = await assertNumeraireUsable(4663, WETH_ROBINHOOD, exploding);
    expect(n.symbol).toBe("WETH");
  });

  it("throws for a non-allow-listed address", async () => {
    await expect(
      assertNumeraireUsable(8453, "0x000000000000000000000000000000000000dEaD", okChecks()),
    ).rejects.toThrow(/not allow-listed/i);
  });
});
