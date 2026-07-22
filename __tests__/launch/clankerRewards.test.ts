import { describe, it, expect } from "vitest";
import { buildClankerRewardRecipients } from "@/lib/launch/clankerRewards";

const PLATFORM = "0x1111111111111111111111111111111111111111" as const;
const CREATOR = "0x2222222222222222222222222222222222222222" as const;
const MINI = "0x3333333333333333333333333333333333333333" as const;
const REFERRER = "0x4444444444444444444444444444444444444444" as const;

describe("buildClankerRewardRecipients", () => {
  it("no referral → platform 5000 / creator 4000 / mini 1000, all Paired, sums 10000", () => {
    const r = buildClankerRewardRecipients({ platform: PLATFORM, creator: CREATOR, miniBuyback: MINI });
    expect(r).toHaveLength(3);
    expect(r.map((x) => x.bps)).toEqual([5000, 4000, 1000]);
    expect(r.map((x) => x.recipient)).toEqual([PLATFORM, CREATOR, MINI]);
    expect(r.every((x) => x.token === "Paired")).toBe(true);
    expect(r.every((x) => x.admin === x.recipient)).toBe(true);
    expect(r.reduce((s, x) => s + x.bps, 0)).toBe(10000);
  });

  it("with referral → platform 4500 / creator 4000 / mini 1000 / referrer 500, sums 10000", () => {
    const r = buildClankerRewardRecipients({
      platform: PLATFORM,
      creator: CREATOR,
      miniBuyback: MINI,
      referrer: REFERRER,
    });
    expect(r).toHaveLength(4);
    expect(r.map((x) => x.bps)).toEqual([4500, 4000, 1000, 500]);
    expect(r[3].recipient).toBe(REFERRER);
    expect(r.every((x) => x.token === "Paired")).toBe(true);
    expect(r.reduce((s, x) => s + x.bps, 0)).toBe(10000);
  });

  it("creator and MINI shares are identical with or without a referrer", () => {
    const without = buildClankerRewardRecipients({ platform: PLATFORM, creator: CREATOR, miniBuyback: MINI });
    const withRef = buildClankerRewardRecipients({ platform: PLATFORM, creator: CREATOR, miniBuyback: MINI, referrer: REFERRER });
    expect(withRef[1].bps).toBe(without[1].bps); // creator 4000
    expect(withRef[2].bps).toBe(without[2].bps); // mini 1000
    expect(without[0].bps - withRef[0].bps).toBe(500); // referrer drawn from platform
  });
});
