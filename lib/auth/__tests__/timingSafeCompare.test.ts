import { describe, it, expect } from "vitest";
import { timingSafeCompare } from "../timingSafeCompare";

describe("timingSafeCompare", () => {
  it("returns true for identical strings", () => {
    expect(timingSafeCompare("secret-abc-123", "secret-abc-123")).toBe(true);
  });

  it("returns false for different strings", () => {
    expect(timingSafeCompare("secret-abc-123", "secret-abc-XYZ")).toBe(false);
  });

  it("returns false when strings differ only in length", () => {
    expect(timingSafeCompare("short", "short-extra")).toBe(false);
  });

  it("returns false for empty vs non-empty", () => {
    expect(timingSafeCompare("", "nonempty")).toBe(false);
  });

  it("returns true for two empty strings", () => {
    // Two empty secrets would both be blocked by the !cronSecret guard upstream,
    // but the function itself must be consistent.
    expect(timingSafeCompare("", "")).toBe(true);
  });

  it("returns false when one string is a prefix of the other", () => {
    expect(timingSafeCompare("abc", "abcd")).toBe(false);
  });

  it("is case-sensitive", () => {
    expect(timingSafeCompare("Secret", "secret")).toBe(false);
  });

  it("handles strings with special characters", () => {
    const s = "s3cr3t!@#$%^&*()-_=+[]{};':\",./<>?";
    expect(timingSafeCompare(s, s)).toBe(true);
    expect(timingSafeCompare(s, s + "x")).toBe(false);
  });

  it("handles unicode strings", () => {
    const s = "密钥🔑";
    expect(timingSafeCompare(s, s)).toBe(true);
    expect(timingSafeCompare(s, "密钥🔒")).toBe(false);
  });

  it("does not throw for any string input", () => {
    expect(() => timingSafeCompare("a".repeat(10000), "b".repeat(10000))).not.toThrow();
  });
});
