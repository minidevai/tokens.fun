import { describe, it, expect } from "vitest";
import { buildClankerConfig, DEFAULT_SNIPER_FEES } from "../clankerConfig";
import { buildEarnKitRewardRecipients } from "../clankerRewards";

const recipients = buildEarnKitRewardRecipients({
  safe: "0x1111111111111111111111111111111111111111",
  creator: "0x2222222222222222222222222222222222222222",
});
const input = { name: "Test", symbol: "TEST", image: "https://earnkit.com/x.png", creator: recipients[1].recipient, recipients };

describe("buildClankerConfig (Base, WETH, dynamic fees)", () => {
  it("launches on Base against WETH with the dynamic hook and the sniper fee", () => {
    const cfg = buildClankerConfig(input);
    expect(cfg.chainId).toBe(8453);
    expect(cfg.pool?.pairedToken).toBe("WETH");
    expect((cfg.fees as { type: string }).type).toBe("dynamic");
    expect(cfg.sniperFees).toEqual(DEFAULT_SNIPER_FEES);
    expect(cfg.tokenAdmin).toBe(input.creator);
    expect(cfg.image).toBe(input.image);
  });

  it("passes the 60/40 recipients through unchanged", () => {
    expect(buildClankerConfig(input).rewards?.recipients.map((r) => r.bps)).toEqual([6000, 4000]);
  });

  it("refuses recipients that don't sum to 10000", () => {
    expect(() => buildClankerConfig({ ...input, recipients: [{ ...recipients[0], bps: 5000 }, recipients[1]] })).toThrow(/10000/);
  });

  it("has no vault and no dev buy", () => {
    const cfg = buildClankerConfig(input);
    expect(cfg.vault).toBeUndefined();
    expect(cfg.devBuy).toBeUndefined();
  });
});
