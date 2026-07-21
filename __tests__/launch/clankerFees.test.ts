import { describe, it, expect, vi, beforeEach } from "vitest";

const availableRewardsMock = vi.fn();
const claimRewardsMock = vi.fn();
vi.mock("clanker-sdk/v4", () => ({
  Clanker: class {
    availableRewards = availableRewardsMock;
    claimRewards = claimRewardsMock;
  },
}));

import { availableClankerRewards, claimClankerRewards, CLANKER_BASE } from "@/lib/launch/clankerFees";

const TOKEN = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
const RECIPIENT = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;
const clients = { walletClient: {}, publicClient: {} };

describe("clankerFees", () => {
  beforeEach(() => {
    availableRewardsMock.mockReset();
    claimRewardsMock.mockReset();
  });

  it("Base addresses are the verified v4 deployment", () => {
    expect(CLANKER_BASE.feeLocker).toBe("0xF3622742b1E446D92e45E22923Ef11C2fcD55D68");
    expect(CLANKER_BASE.dynamicHookV2).toBe("0xd60D6B218116cFd801E28F78d011a203D2b068Cc");
    expect(CLANKER_BASE.weth).toBe("0x4200000000000000000000000000000000000006");
  });

  it("availableClankerRewards returns the claimable bigint", async () => {
    availableRewardsMock.mockResolvedValue(BigInt(123456789));
    const amt = await availableClankerRewards(clients, TOKEN, RECIPIENT);
    expect(amt).toBe(BigInt(123456789));
    expect(availableRewardsMock).toHaveBeenCalledWith({ token: TOKEN, rewardRecipient: RECIPIENT });
  });

  it("claimClankerRewards returns the tx hash on success", async () => {
    claimRewardsMock.mockResolvedValue({ txHash: "0xdead", error: undefined });
    const tx = await claimClankerRewards(clients, TOKEN, RECIPIENT);
    expect(tx).toBe("0xdead");
    expect(claimRewardsMock).toHaveBeenCalledWith({ token: TOKEN, rewardRecipient: RECIPIENT });
  });

  it("claimClankerRewards throws on SDK error", async () => {
    claimRewardsMock.mockResolvedValue({ txHash: undefined, error: { message: "NoFeesToClaim" } });
    await expect(claimClankerRewards(clients, TOKEN, RECIPIENT)).rejects.toThrow(/NoFeesToClaim/);
  });
});
