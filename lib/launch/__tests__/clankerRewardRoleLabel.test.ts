import { describe, it, expect } from "vitest";
import {
  clankerRewardRoleLabel,
  buildClankerRewardRecipients,
} from "../clankerRewards";

const W = {
  platform: ("0x" + "1".repeat(40)) as `0x${string}`,
  creator: ("0x" + "2".repeat(40)) as `0x${string}`,
  miniBuyback: ("0x" + "3".repeat(40)) as `0x${string}`,
};
const REFERRER = ("0x" + "4".repeat(40)) as `0x${string}`;

describe("clankerRewardRoleLabel", () => {
  it("labels each on-chain reward slot by its funding role", () => {
    expect(clankerRewardRoleLabel(0)).toBe("Platform Wallet");
    expect(clankerRewardRoleLabel(1)).toBe("Token Creator Wallet");
    expect(clankerRewardRoleLabel(2)).toBe("MINI Buyback Wallet");
    expect(clankerRewardRoleLabel(3)).toBe("Referrer Wallet");
  });

  it("falls back for an out-of-range slot", () => {
    expect(clankerRewardRoleLabel(4)).toBe("Reward Slot 4");
  });

  it("stays in lockstep with buildClankerRewardRecipients order (no referral)", () => {
    // The label at index i must match the wallet the builder puts at index i.
    const recipients = buildClankerRewardRecipients(W);
    expect(recipients[0].recipient).toBe(W.platform);
    expect(clankerRewardRoleLabel(0)).toBe("Platform Wallet");
    expect(recipients[1].recipient).toBe(W.creator);
    expect(clankerRewardRoleLabel(1)).toBe("Token Creator Wallet");
    expect(recipients[2].recipient).toBe(W.miniBuyback);
    expect(clankerRewardRoleLabel(2)).toBe("MINI Buyback Wallet");
  });

  it("stays in lockstep with the referral split (4 slots)", () => {
    const recipients = buildClankerRewardRecipients(W);
    const withRef = buildClankerRewardRecipients({ ...W, referrer: REFERRER });
    expect(recipients.length).toBe(3);
    expect(withRef[3].recipient).toBe(REFERRER);
    expect(clankerRewardRoleLabel(3)).toBe("Referrer Wallet");
  });
});
