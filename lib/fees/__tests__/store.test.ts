import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { toFeeEventValues } from "../store";

describe("toFeeEventValues", () => {
  it("lowercases addresses and serialises bigints as decimal strings", () => {
    const v = toFeeEventValues({
      chainId: 8453, txHash: "0xABC", logIndex: 3, leg: 0, blockNumber: BigInt(123), blockTime: new Date("2026-09-01T00:00:00Z"),
      tokenAddress: "0xTOKEN", protocol: "clanker", source: "clanker_feelocker", role: "platform", slotIndex: 0,
      recipient: "0xREC", feeToken: "0xWETH", amountRaw: BigInt("7380715705765407"), decimals: 18,
    });
    expect(v).toEqual([8453, "0xabc", 3, 0, "123", "2026-09-01T00:00:00.000Z", "0xtoken", "clanker", "clanker_feelocker", "platform", 0, "0xrec", "0xweth", "7380715705765407", 18]);
  });
  it("keeps a null token address null", () => {
    const v = toFeeEventValues({
      chainId: 8453, txHash: "0x1", logIndex: 1, leg: 0, blockNumber: BigInt(1), blockTime: new Date(0),
      tokenAddress: null, protocol: "doppler", source: "rehype_hook", role: "platform", slotIndex: null,
      recipient: "0x2", feeToken: "0x3", amountRaw: BigInt(1), decimals: 18,
    });
    expect(v[6]).toBeNull();
  });
});
