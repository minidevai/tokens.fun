import { describe, expect, it } from "vitest";
import { buildEarnKitRewardRecipients, EARNKIT_REWARD_BPS } from "../clankerRewards";

const W = {
  safe: "0x00000000000000000000000000000000000000aa",
  creator: "0x00000000000000000000000000000000000000bb",
} as const;

describe("buildEarnKitRewardRecipients (v3: Safe 60 / creator 40, MINI's 10 ended)", () => {
  it("orders the Safe then the creator with 6000/4000, both Paired", () => {
    expect(buildEarnKitRewardRecipients(W).map((x) => [x.recipient, x.bps, x.token])).toEqual([
      [W.safe, 6000, "Paired"],
      [W.creator, 4000, "Paired"],
    ]);
    expect(EARNKIT_REWARD_BPS).toEqual({ safe: 6000, creator: 4000 });
  });

  it("the Safe administers its slot, the creator its own", () => {
    expect(buildEarnKitRewardRecipients(W).map((x) => x.admin)).toEqual([W.safe, W.creator]);
  });

  it("throws when the creator is the Safe (any case)", () => {
    expect(() => buildEarnKitRewardRecipients({ ...W, creator: W.safe })).toThrow(/distinct/);
    expect(() =>
      buildEarnKitRewardRecipients({ ...W, creator: "0x00000000000000000000000000000000000000AA" }),
    ).toThrow(/distinct/);
  });
});
