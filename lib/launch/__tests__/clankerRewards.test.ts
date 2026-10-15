import { describe, expect, it } from "vitest";
import { buildEarnKitRewardRecipients, EARNKIT_REWARD_BPS } from "../clankerRewards";

const W = {
  safe: "0x00000000000000000000000000000000000000aa",
  creator: "0x00000000000000000000000000000000000000bb",
  miniBuyback: "0x00000000000000000000000000000000000000cc",
} as const;

describe("buildEarnKitRewardRecipients (v2.13: no builder bonus slot)", () => {
  it("14.1 orders platform(Safe), creator, MINI with 5000/4000/1000, all Paired", () => {
    expect(buildEarnKitRewardRecipients(W).map((x) => [x.recipient, x.bps, x.token])).toEqual([
      [W.safe, 5000, "Paired"],
      [W.creator, 4000, "Paired"],
      [W.miniBuyback, 1000, "Paired"],
    ]);
    expect(EARNKIT_REWARD_BPS).toEqual({ platform: 5000, creator: 4000, miniBuyback: 1000 });
  });

  it("14.2 the Safe administers every slot except the creator's own", () => {
    expect(buildEarnKitRewardRecipients(W).map((x) => x.admin)).toEqual([W.safe, W.creator, W.safe]);
  });

  it("14.3 throws when any two wallets are the same (any case)", () => {
    expect(() => buildEarnKitRewardRecipients({ ...W, creator: W.safe })).toThrow(/distinct/);
    expect(() => buildEarnKitRewardRecipients({ ...W, miniBuyback: W.creator.toUpperCase().replace("0X", "0x") as `0x${string}` })).toThrow(/distinct/);
  });
});
