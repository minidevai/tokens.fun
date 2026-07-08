import { describe, it, expect } from "vitest";
import { getLaunchProvider } from "../registry";
import { ClankerProvider } from "../clankerProvider";
import { DopplerProvider } from "../dopplerProvider";

describe("launch provider registry", () => {
  it("returns the Clanker provider for Arbitrum (42161)", () => {
    const p = getLaunchProvider(42161);
    expect(p).toBeInstanceOf(ClankerProvider);
    expect(p.protocol).toBe("clanker");
    expect(p.chainId).toBe(42161);
  });

  it("returns the Doppler provider for Base (8453)", () => {
    const p = getLaunchProvider(8453);
    expect(p).toBeInstanceOf(DopplerProvider);
    expect(p.protocol).toBe("doppler");
    expect(p.chainId).toBe(8453);
  });

  it("throws for an unsupported chain", () => {
    expect(() => getLaunchProvider(1)).toThrow(/unsupported|no launch provider/i);
  });

  it("provider protocol matches the chain registry", () => {
    expect(getLaunchProvider(8453).protocol).toBe("doppler");
    expect(getLaunchProvider(42161).protocol).toBe("clanker");
  });
});
