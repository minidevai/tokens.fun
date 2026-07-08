import { describe, it, expect } from "vitest";
import { buildClankerConfig } from "../clankerProvider";
import type { NormalizedLaunchConfig } from "../types";

const WETH_ARB = "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1";

function baseConfig(): NormalizedLaunchConfig {
  return {
    name: "My Token",
    symbol: "MTK",
    tokenURI: "ipfs://bafkreitestimage",
    creatorAddress: "0x1111111111111111111111111111111111111111",
    // The product economics: 40% platform / 50% creator / 10% MINI buyback
    rewardRecipients: [
      { address: "0x2222222222222222222222222222222222222222", bps: 4000, role: "platform" },
      { address: "0x1111111111111111111111111111111111111111", bps: 5000, role: "creator" },
      { address: "0x3333333333333333333333333333333333333333", bps: 1000, role: "buyback" },
    ],
    metadata: { description: "desc", socialMediaUrls: [{ platform: "x", url: "https://x.com/a" }] },
  };
}

describe("buildClankerConfig (verified Clanker v4 economics)", () => {
  it("targets Arbitrum and uses the creator as tokenAdmin", () => {
    const c = buildClankerConfig(baseConfig());
    expect(c.chainId).toBe(42161);
    expect(c.tokenAdmin).toBe("0x1111111111111111111111111111111111111111");
    expect(c.name).toBe("My Token");
    expect(c.symbol).toBe("MTK");
    expect(c.image).toBe("ipfs://bafkreitestimage");
    expect(c.vanity).toBe(false);
  });

  it("pairs against WETH with the standard pool positions", () => {
    const c = buildClankerConfig(baseConfig());
    expect(c.pool.pairedToken === "WETH" || (c.pool.pairedToken as string).toLowerCase() === WETH_ARB.toLowerCase()).toBe(true);
    expect(Array.isArray(c.pool.positions)).toBe(true);
    expect(c.pool.positions.length).toBeGreaterThan(0);
  });

  it("ALL fee recipients receive in WETH (token: 'Paired') — the core requirement", () => {
    const c = buildClankerConfig(baseConfig());
    expect(c.rewards.recipients).toHaveLength(3);
    for (const r of c.rewards.recipients) {
      expect(r.token).toBe("Paired"); // Paired = WETH; locker auto-swaps token-side fees
    }
  });

  it("preserves the 40/50/10 split and the recipient addresses", () => {
    const c = buildClankerConfig(baseConfig());
    const byBps = Object.fromEntries(c.rewards.recipients.map((r) => [r.bps, r.recipient.toLowerCase()]));
    expect(byBps[4000]).toBe("0x2222222222222222222222222222222222222222");
    expect(byBps[5000]).toBe("0x1111111111111111111111111111111111111111");
    expect(byBps[1000]).toBe("0x3333333333333333333333333333333333333333");
    const sum = c.rewards.recipients.reduce((s, r) => s + r.bps, 0);
    expect(sum).toBe(10000);
  });

  it("rejects a recipient split that does not sum to 10000 bps", () => {
    const bad = baseConfig();
    bad.rewardRecipients[0].bps = 3000; // now sums to 9000
    expect(() => buildClankerConfig(bad)).toThrow(/10000|100%/i);
  });

  it("uses a static 1% fee config", () => {
    const c = buildClankerConfig(baseConfig());
    expect(c.fees.type).toBe("static");
  });

  it("omits devBuy when no dev buy is requested, includes it when > 0", () => {
    expect(buildClankerConfig(baseConfig()).devBuy).toBeUndefined();
    const withBuy = buildClankerConfig({ ...baseConfig(), devBuyEth: 0.01 });
    expect(withBuy.devBuy?.ethAmount).toBe(0.01);
  });

  it("maps vesting to a Clanker vault and rejects >30% (Clanker's cap)", () => {
    const vested = buildClankerConfig({
      ...baseConfig(),
      vesting: { percentage: 10, lockupDays: 30, vestingDays: 60, recipient: "0x1111111111111111111111111111111111111111" },
    });
    expect(vested.vault?.percentage).toBe(10);
    expect(vested.vault?.lockupDuration).toBe(30 * 86400);
    expect(() =>
      buildClankerConfig({ ...baseConfig(), vesting: { percentage: 40, lockupDays: 30 } }),
    ).toThrow(/30/);
  });
});
