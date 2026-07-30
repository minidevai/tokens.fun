import { describe, it, expect } from "vitest";
import { coinPageUrl } from "@/lib/launch/coinRedirect";

const ORIGIN = "https://tokens.fun";
const ADDR = "0x1234567890abcdef1234567890abcdef12345678";

describe("coinPageUrl", () => {
  it("builds the coin page URL for a valid token address", () => {
    expect(coinPageUrl(ORIGIN, ADDR)).toBe(`${ORIGIN}/coin/${ADDR}`);
  });

  it("does not double a trailing slash on the origin", () => {
    expect(coinPageUrl("https://tokens.fun/", ADDR)).toBe(`${ORIGIN}/coin/${ADDR}`);
  });

  // Regression guard: the post-launch redirect must never send the user to
  // /coin/undefined (or /coin/ with a malformed address). Before the fix the
  // success handler assumed a good address; this locks that assumption in.
  it.each(["", "undefined", "null", "0x123", "not-an-address"])(
    "throws instead of building a malformed URL for %j",
    (bad) => {
      expect(() => coinPageUrl(ORIGIN, bad as string)).toThrow();
    },
  );
});
