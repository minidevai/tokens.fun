import { describe, expect, it } from "vitest";

import {
  getCollectEventContractCandidates,
  getCollectFeesContractCandidates,
  mapPoolFeesToTokenSides,
  resolveGrossPendingFees,
} from "@/lib/doppler-fee-revenue";

describe("mapPoolFeesToTokenSides", () => {
  it("treats the token as currency0 when it sorts before WETH", () => {
    const result = mapPoolFeesToTokenSides({
      tokenAddress: "0x1000000000000000000000000000000000000000",
      pairedToken: "0x4200000000000000000000000000000000000006",
      fees0Raw: "10",
      fees1Raw: "20",
    });

    expect(result).toEqual({
      tokenFeesRaw: "10",
      wethFeesRaw: "20",
      tokenIsCurrency0: true,
    });
  });

  it("treats the token as currency1 when it sorts after WETH", () => {
    const result = mapPoolFeesToTokenSides({
      tokenAddress: "0xf000000000000000000000000000000000000000",
      pairedToken: "0x4200000000000000000000000000000000000006",
      fees0Raw: "10",
      fees1Raw: "20",
    });

    expect(result).toEqual({
      tokenFeesRaw: "20",
      wethFeesRaw: "10",
      tokenIsCurrency0: false,
    });
  });
});

describe("getCollectEventContractCandidates", () => {
  it("returns a stable deduplicated list of Doppler event emitters", () => {
    const candidates = getCollectEventContractCandidates();

    expect(candidates.length).toBeGreaterThan(1);
    expect(new Set(candidates).size).toBe(candidates.length);
    expect(candidates).toContain("0xBDF938149ac6a781F94FAa0ed45E6A0e984c6544");
    expect(candidates).toContain("0xD59cE43E53D69F190E15d9822Fb4540dCcc91178");
  });
});

describe("getCollectFeesContractCandidates", () => {
  it("deduplicates configured addresses while preserving fallback options", () => {
    const candidates = getCollectFeesContractCandidates({
      locker: "0x1111111111111111111111111111111111111111",
      poolHook: "0x1111111111111111111111111111111111111111",
    });

    expect(candidates[0]).toBe("0x1111111111111111111111111111111111111111");
    expect(new Set(candidates).size).toBe(candidates.length);
    expect(candidates.length).toBeGreaterThan(1);
  });
});

describe("resolveGrossPendingFees", () => {
  it("uses the beneficiary + airlock breakdown when it is larger than the base fee fields", () => {
    const result = resolveGrossPendingFees({
      fees0: BigInt(0),
      fees1: BigInt(0),
      beneficiaryFees0: BigInt(10),
      beneficiaryFees1: BigInt(20),
      airlockOwnerFees0: BigInt(5),
      airlockOwnerFees1: BigInt(7),
    });

    expect(result).toEqual({
      grossFees0: BigInt(15),
      grossFees1: BigInt(27),
    });
  });

  it("keeps the base fee fields when they already exceed the breakdown sum", () => {
    const result = resolveGrossPendingFees({
      fees0: BigInt(100),
      fees1: BigInt(200),
      beneficiaryFees0: BigInt(10),
      beneficiaryFees1: BigInt(20),
      airlockOwnerFees0: BigInt(5),
      airlockOwnerFees1: BigInt(7),
    });

    expect(result).toEqual({
      grossFees0: BigInt(100),
      grossFees1: BigInt(200),
    });
  });
});
