import { describe, it, expect } from "vitest";
import { buildArbitrumLaunchConfig, ARBITRUM_SPLIT_BPS } from "../buildConfig";

const input = {
  name: "My Token",
  symbol: "MTK",
  tokenURI: "ipfs://bafkreitest",
  creatorAddress: "0x1111111111111111111111111111111111111111" as const,
  platformWallet: "0x2222222222222222222222222222222222222222" as const,
  buybackWallet: "0x3333333333333333333333333333333333333333" as const,
  description: "hi",
  socialMediaUrls: [{ platform: "x", url: "https://x.com/a" }],
};

describe("buildArbitrumLaunchConfig", () => {
  it("uses the 40/50/10 platform/creator/buyback split", () => {
    expect(ARBITRUM_SPLIT_BPS).toEqual({ platform: 4000, creator: 5000, buyback: 1000 });
    const cfg = buildArbitrumLaunchConfig(input);
    const byRole = Object.fromEntries(cfg.rewardRecipients.map((r) => [r.role, r]));
    expect(byRole.platform.bps).toBe(4000);
    expect(byRole.platform.address).toBe(input.platformWallet);
    expect(byRole.creator.bps).toBe(5000);
    expect(byRole.creator.address).toBe(input.creatorAddress);
    expect(byRole.buyback.bps).toBe(1000);
    expect(byRole.buyback.address).toBe(input.buybackWallet);
  });

  it("recipient bps sum to 10000", () => {
    const cfg = buildArbitrumLaunchConfig(input);
    expect(cfg.rewardRecipients.reduce((s, r) => s + r.bps, 0)).toBe(10000);
  });

  it("passes through identity + metadata fields", () => {
    const cfg = buildArbitrumLaunchConfig(input);
    expect(cfg.name).toBe("My Token");
    expect(cfg.symbol).toBe("MTK");
    expect(cfg.tokenURI).toBe("ipfs://bafkreitest");
    expect(cfg.creatorAddress).toBe(input.creatorAddress);
    expect(cfg.metadata?.description).toBe("hi");
    expect(cfg.metadata?.socialMediaUrls).toEqual([{ platform: "x", url: "https://x.com/a" }]);
  });

  it("drops the buyback recipient when no buyback wallet, re-weighting creator", () => {
    const cfg = buildArbitrumLaunchConfig({ ...input, buybackWallet: undefined });
    const roles = cfg.rewardRecipients.map((r) => r.role);
    expect(roles).not.toContain("buyback");
    // the 10% buyback share folds into the creator so it still sums to 10000
    expect(cfg.rewardRecipients.reduce((s, r) => s + r.bps, 0)).toBe(10000);
    const creator = cfg.rewardRecipients.find((r) => r.role === "creator");
    expect(creator?.bps).toBe(6000);
  });

  it("forwards an optional dev buy", () => {
    expect(buildArbitrumLaunchConfig(input).devBuyEth).toBeUndefined();
    expect(buildArbitrumLaunchConfig({ ...input, devBuyEth: 0.02 }).devBuyEth).toBe(0.02);
  });

  it("produces a config that buildClankerConfig accepts", async () => {
    const { buildClankerConfig } = await import("../clankerProvider");
    const clanker = buildClankerConfig(buildArbitrumLaunchConfig(input));
    expect(clanker.rewards.recipients).toHaveLength(3);
    for (const r of clanker.rewards.recipients) expect(r.token).toBe("Paired");
  });
});
