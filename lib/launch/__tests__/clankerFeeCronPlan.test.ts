import { describe, it, expect } from "vitest";
import {
  CLANKER_LOCKER_BASE_LEGACY,
  creditForHarvest,
  lockerCandidates,
  pickLocker,
  planFeeCollectionByChain,
} from "../clankerFeeCronPlan";
import { WETH_BASE } from "../numeraires";
import { getChain } from "@/lib/chains/registry";

const RECIP_A = "0x1111111111111111111111111111111111111111";
const tok = (tokenAddress: string, chainId: number | null, pairedToken: string | null) => ({
  tokenAddress,
  chainId,
  pairedToken,
  rewardRecipients: [{ recipient: RECIP_A }],
});

describe("planFeeCollectionByChain (Base)", () => {
  it("plans a WETH-paired Base coin's WETH bucket", () => {
    const work = planFeeCollectionByChain([tok("0xaaa", 8453, WETH_BASE)]);
    expect(work).toHaveLength(1);
    expect(work[0].chainId).toBe(8453);
    expect(work[0].unknownPairs).toEqual([]);
    expect(work[0].targets.map((t) => t.feeToken.toLowerCase())).toEqual([WETH_BASE]);
  });

  it("treats a missing chain_id as Base", () => {
    expect(planFeeCollectionByChain([tok("0xccc", null, WETH_BASE)])[0].chainId).toBe(8453);
  });

  it("reports an unknown paired token instead of guessing WETH", () => {
    const work = planFeeCollectionByChain([tok("0xddd", 8453, "0x9999999999999999999999999999999999999999")]);
    expect(work[0].unknownPairs.length).toBe(1);
  });
});

describe("locker resolution", () => {
  it("offers Base's current locker first, then the pre-4.2.19 one", () => {
    expect(lockerCandidates(8453)).toEqual([getChain(8453).clankerLocker, CLANKER_LOCKER_BASE_LEGACY]);
  });

  it("stops at the first locker that simulates, and returns null when none does", async () => {
    const seen: string[] = [];
    const ok = await pickLocker(8453, "0xaaa", async (l) => (seen.push(l), true));
    expect(ok).toBe(getChain(8453).clankerLocker);
    expect(seen).toHaveLength(1);
    expect(await pickLocker(8453, "0xaaa", async () => false)).toBeNull();
    expect(await pickLocker(8453, "0xaaa", async () => { throw new Error("rpc"); })).toBeNull();
  });
});

describe("creditForHarvest", () => {
  it("credits WETH at face value, zero as zero, anything else as null (never 0)", () => {
    const chainWethLc = WETH_BASE;
    expect(creditForHarvest({ feeToken: WETH_BASE.toUpperCase().replace("0X", "0x"), chainWethLc, realizedRaw: BigInt(7) })).toBe(BigInt(7));
    expect(creditForHarvest({ feeToken: "0x1234", chainWethLc, realizedRaw: BigInt(0) })).toBe(BigInt(0));
    expect(creditForHarvest({ feeToken: "0x1234", chainWethLc, realizedRaw: BigInt(5) })).toBeNull();
  });
});
