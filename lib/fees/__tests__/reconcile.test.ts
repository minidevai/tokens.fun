import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { findMismatches } from "../reconcile";

describe("findMismatches", () => {
  const totals = [
    { feeOwner: "0xa", feeToken: "0xw", deposited: BigInt(100), claimed: BigInt(60) },
    { feeOwner: "0xb", feeToken: "0xw", deposited: BigInt(10), claimed: BigInt(10) },
  ];
  it("passes when deposited − claimed equals availableFees", () => {
    expect(findMismatches(totals, new Map([["0xa:0xw", BigInt(40)], ["0xb:0xw", BigInt(0)]]))).toEqual([]);
  });
  it("reports each disagreeing pair (e.g. partial getLogs)", () => {
    expect(findMismatches(totals, new Map([["0xa:0xw", BigInt(41)], ["0xb:0xw", BigInt(0)]]))).toEqual([
      { feeOwner: "0xa", feeToken: "0xw", expected: BigInt(40), onchain: BigInt(41) },
    ]);
  });
  it("treats a missing onchain read as a mismatch, not a pass", () => {
    expect(findMismatches(totals.slice(0, 1), new Map())).toHaveLength(1);
  });
});
