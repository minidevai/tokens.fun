import { describe, it, expect, vi } from "vitest";
import { encodeEventTopics, encodeAbiParameters, parseAbiItem } from "viem";
import {
  availableClankerWeth,
  claimClankerWeth,
  collectClankerRewards,
  parseHarvestedWeth,
  CLANKER_BASE,
} from "@/lib/launch/clankerFees";
import { getChain } from "@/lib/chains/registry";

const RECIPIENT = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;
// Token address > WETH (0x4200…), so WETH is currency0 → amount0 is the WETH side.
const TOKEN = "0xcccccccccccccccccccccccccccccccccccccccc" as const;

describe("clankerFees", () => {
  it("Base addresses are the verified v4 deployment", () => {
    expect(CLANKER_BASE.feeLocker).toBe("0xF3622742b1E446D92e45E22923Ef11C2fcD55D68");
    expect(CLANKER_BASE.lpLockerFeeConversion).toBe("0x63D2DfEA64b3433F4071A98665bcD7Ca14d93496");
    expect(CLANKER_BASE.weth).toBe("0x4200000000000000000000000000000000000006");
  });

  it("availableClankerWeth reads availableFees(recipient, WETH) — NOT the clanker token", async () => {
    const readContract = vi.fn().mockResolvedValue(BigInt(500));
    const amt = await availableClankerWeth({ readContract }, RECIPIENT);
    expect(amt).toBe(BigInt(500));
    const call = readContract.mock.calls[0][0];
    expect(call.address).toBe(CLANKER_BASE.feeLocker);
    expect(call.functionName).toBe("availableFees");
    // args = [recipient, WETH] — the P0 fix: fee token is WETH, not the clanker token
    expect(call.args[1]).toBe(CLANKER_BASE.weth);
  });

  it("claimClankerWeth claims (recipient, WETH)", async () => {
    const writeContract = vi.fn().mockResolvedValue("0xdead");
    const tx = await claimClankerWeth({ writeContract }, RECIPIENT);
    expect(tx).toBe("0xdead");
    const call = writeContract.mock.calls[0][0];
    expect(call.functionName).toBe("claim");
    expect(call.args[1]).toBe(CLANKER_BASE.weth);
  });

  it("collectClankerRewards harvests the pool via the fee-conversion locker", async () => {
    const writeContract = vi.fn().mockResolvedValue("0xbeef");
    await collectClankerRewards({ writeContract }, TOKEN);
    const call = writeContract.mock.calls[0][0];
    expect(call.address).toBe(getChain(8453).clankerLocker);
    expect(call.functionName).toBe("collectRewards");
    await collectClankerRewards({ writeContract }, TOKEN, 8453, CLANKER_BASE.lpLockerFeeConversion);
    expect(writeContract.mock.calls[1][0].address).toBe(CLANKER_BASE.lpLockerFeeConversion);
  });

  it("parseHarvestedWeth sums the WETH side + converted (FeesSwapped) output", () => {
    const claimed = parseAbiItem(
      "event ClaimedRewards(address indexed token, uint256 amount0, uint256 amount1, uint256[] rewards0, uint256[] rewards1)",
    );
    const swapped = parseAbiItem(
      "event FeesSwapped(address indexed token, address indexed rewardToken, uint256 amountSwapped, address indexed swappedToken, uint256 amountOut)",
    );
    // WETH is currency0 here (token addr > WETH), so amount0 = WETH-side = 1000.
    const claimedTopics = encodeEventTopics({ abi: [claimed], eventName: "ClaimedRewards", args: { token: TOKEN } });
    const claimedData = encodeAbiParameters(
      [{ type: "uint256" }, { type: "uint256" }, { type: "uint256[]" }, { type: "uint256[]" }],
      [BigInt(1000), BigInt(7), [BigInt(1000)], [BigInt(7)]],
    );
    const swappedTopics = encodeEventTopics({
      abi: [swapped],
      eventName: "FeesSwapped",
      args: { token: TOKEN, rewardToken: TOKEN, swappedToken: CLANKER_BASE.weth },
    });
    const swappedData = encodeAbiParameters(
      [{ type: "uint256" }, { type: "uint256" }],
      [BigInt(7), BigInt(250)],
    );
    const receipt = {
      logs: [
        { address: CLANKER_BASE.lpLockerFeeConversion, topics: claimedTopics, data: claimedData },
        { address: CLANKER_BASE.lpLockerFeeConversion, topics: swappedTopics, data: swappedData },
      ],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;
    // 1000 (WETH side) + 250 (token→WETH swap output) = 1250
    // The legacy locker emitted these logs, so they count only when that locker is named.
    expect(parseHarvestedWeth(receipt, TOKEN, 8453, CLANKER_BASE.lpLockerFeeConversion)).toBe(BigInt(1250));
    expect(parseHarvestedWeth(receipt, TOKEN)).toBe(BigInt(0));
  });

  it("parseHarvestedWeth returns 0 for a no-op harvest (no matching logs)", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(parseHarvestedWeth({ logs: [] } as any, TOKEN)).toBe(BigInt(0));
  });
});
