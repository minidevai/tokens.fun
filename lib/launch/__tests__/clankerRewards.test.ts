import { describe, expect, it } from "vitest";
import { buildEarnKitRewardRecipients, EARNKIT_REWARD_BPS } from "../clankerRewards";

const W = {
  safe: "0x00000000000000000000000000000000000000aa",
  creator: "0x00000000000000000000000000000000000000bb",
  miniBuyback: "0x00000000000000000000000000000000000000cc",
  bonus: "0x00000000000000000000000000000000000000dd",
} as const;

describe("buildEarnKitRewardRecipients", () => {
  it("orders platform(Safe), creator, MINI, bonus with 3000/4000/1000/2000, all Paired", () => {
    const r = buildEarnKitRewardRecipients(W);
    expect(r.map((x) => [x.recipient, x.bps, x.token])).toEqual([
      [W.safe, 3000, "Paired"],
      [W.creator, 4000, "Paired"],
      [W.miniBuyback, 1000, "Paired"],
      [W.bonus, 2000, "Paired"],
    ]);
    expect(EARNKIT_REWARD_BPS).toEqual({ platform: 3000, creator: 4000, miniBuyback: 1000, bonus: 2000 });
  });

  it("the Safe administers every slot except the creator's own", () => {
    expect(buildEarnKitRewardRecipients(W).map((x) => x.admin)).toEqual([W.safe, W.creator, W.safe, W.safe]);
  });

  it("throws when any two wallets are the same (any case): a shared wallet misroutes a slot for every coin", () => {
    expect(() => buildEarnKitRewardRecipients({ ...W, creator: W.bonus })).toThrow(/distinct/);
    expect(() => buildEarnKitRewardRecipients({ ...W, bonus: W.safe })).toThrow(/distinct/);
    expect(() => buildEarnKitRewardRecipients({ ...W, bonus: W.miniBuyback.toUpperCase().replace("0X", "0x") as `0x${string}` })).toThrow(/distinct/);
  });
});
