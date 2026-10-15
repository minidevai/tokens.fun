import { describe, it, expect } from "vitest";
import { recipientsAt, roleFor, isTrackedToken, chunkRanges } from "../recipients";
import type { RecipientUpdate } from "../types";

const MINI = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
const A = "0x749565c3e1e96d7944680e684e005ca20e0bdab3";
const B = "0x99bea6c1a39810855a4e5222fd8d874fd10c4b61";
const C = "0x7c0460aaf5d6dda08acd3e9161ee2bac75a87090";
const PLATFORM = "0xc8a889577446153e28d42254b75238ae31ec7d57";
const upd = (block: number, old: string, next: string): RecipientUpdate => ({
  chainId: 8453, txHash: "0x" + block.toString(16), logIndex: 5, blockNumber: BigInt(block),
  locker: "0x63d2dfea64b3433f4071a98665bcd7ca14d93496", tokenAddress: MINI, rewardIndex: 0, oldRecipient: old, newRecipient: next,
});
const history = [upd(38675864, A, B), upd(38688625, B, C)];

describe("recipientsAt", () => {
  it("rewinds MINI's recipient history", () => {
    expect(recipientsAt([C], history, BigInt(38000000), 0)).toEqual([A]);
    expect(recipientsAt([C], history, BigInt(38680000), 0)).toEqual([B]);
    expect(recipientsAt([C], history, BigInt(40000000), 0)).toEqual([C]);
  });
  it("treats an update later in the same block as not yet applied", () => {
    expect(recipientsAt([C], history, BigInt(38688625), 1)).toEqual([B]);
    expect(recipientsAt([C], history, BigInt(38688625), 9)).toEqual([C]);
  });
});

describe("roleFor", () => {
  it("maps slots by index, MINI always mini_owner", () => {
    expect([0, 1, 2, 3].map((s) => roleFor("0xabc", s))).toEqual(["platform", "creator", "mini_buyback", "referrer"]);
    expect(roleFor("0xabc", 4)).toBeNull();
    expect(roleFor(MINI, 0)).toBe("mini_owner");
  });

  it("slot 3 is builder_bonus only when earnkitBonusSlot is set; everything else is unaffected", () => {
    // An EarnKit 4-slot coin: 0-2 are the same roles as any other token, only slot 3 differs.
    expect([0, 1, 2, 3].map((s) => roleFor("0xabc", s, true))).toEqual(["platform", "creator", "mini_buyback", "builder_bonus"]);
    // A main-caller referral coin (or the default, earnkitBonusSlot=false) keeps "referrer".
    expect(roleFor("0xabc", 3, false)).toBe("referrer");
    expect(roleFor("0xabc", 3)).toBe("referrer");
    // MINI's own role always wins, even if (nonsensically) flagged earnkitBonusSlot.
    expect(roleFor(MINI, 3, true)).toBe("mini_owner");
  });
});

describe("isTrackedToken", () => {
  it("tracks MINI and any token whose slot 0 is the platform wallet, nothing else", () => {
    expect(isTrackedToken(MINI, [C], [PLATFORM])).toBe(true);
    expect(isTrackedToken("0xdead", [PLATFORM, "0x1", "0x2"], [PLATFORM])).toBe(true);
    expect(isTrackedToken("0xdead", ["0x1", C], [PLATFORM])).toBe(false); // third-party token paying 0x7c04
  });
  it("tracks a token whose slot 0 is any wallet in the platform set (wallet rotation)", () => {
    const NEXT = "0x1111111111111111111111111111111111111111";
    const set = new Set([PLATFORM, NEXT]);
    expect(isTrackedToken("0xdead", [NEXT, "0x1"], set)).toBe(true);
    expect(isTrackedToken("0xdead", [PLATFORM.toUpperCase().replace("0X", "0x"), "0x1"], [PLATFORM, NEXT])).toBe(true);
    expect(isTrackedToken("0xdead", ["0x1", NEXT], set)).toBe(false);
  });

  const SAFE = "0x" + "55".repeat(20);

  it("tracks a token whose slot 0 is the EarnKit Safe, only when the caller passes it", () => {
    // The caller must already know this specific token is EarnKit-sourced before passing earnkitSafe —
    // isTrackedToken itself has no notion of "source". Safe isn't in `platforms` for this check.
    expect(isTrackedToken("0xdead", [SAFE, "0x1"], [PLATFORM], SAFE)).toBe(true);
    // Without earnkitSafe, the Safe is just another non-platform wallet — not tracked.
    expect(isTrackedToken("0xdead", [SAFE, "0x1"], [PLATFORM])).toBe(false);
    expect(isTrackedToken("0xdead", [SAFE, "0x1"], [PLATFORM], null)).toBe(false);
    // Case-insensitive, same as the platform-set check.
    expect(isTrackedToken("0xdead", [SAFE.toUpperCase().replace("0X", "0x")], [PLATFORM], SAFE)).toBe(true);
  });
});

describe("chunkRanges", () => {
  it("covers [from,to] inclusively without overlap", () => {
    expect(chunkRanges(BigInt(0), BigInt(25), BigInt(10))).toEqual([[BigInt(0), BigInt(9)], [BigInt(10), BigInt(19)], [BigInt(20), BigInt(25)]]);
    expect(chunkRanges(BigInt(5), BigInt(4), BigInt(10))).toEqual([]);
  });
});

// Pin (regression guard, passes on pre-v2.13 code too): a v2.13 3-slot EarnKit coin is tracked by
// its Safe slot 0 and has no builder_bonus role (the indexer sets earnkitBonusSlot only for 4-slot coins).
it("14.6 a 3-slot EarnKit coin: slot 0 is platform revenue (the Safe), no builder_bonus role", () => {
  expect(roleFor("0x" + "1".repeat(40), 0, false)).toBe("platform");
  expect(roleFor("0x" + "1".repeat(40), 2, false)).toBe("mini_buyback");
  const safe = "0x" + "5".repeat(40);
  expect(isTrackedToken("0x" + "1".repeat(40), [safe, "0x" + "2".repeat(40), "0x" + "3".repeat(40)], [], safe)).toBe(true);
});
