import { describe, it, expect } from "vitest";
import { BUILDER_TOKEN_ADDRESS, isBuilderToken } from "../config";

describe("isBuilderToken", () => {
  it("matches the Builder token address case-insensitively", () => {
    expect(isBuilderToken(BUILDER_TOKEN_ADDRESS)).toBe(true);
    expect(isBuilderToken(BUILDER_TOKEN_ADDRESS.toUpperCase())).toBe(true);
    expect(
      isBuilderToken("0x8d884c89B0bb427BEEE6acad15a8580E2ff63641"),
    ).toBe(true);
  });

  it("does not match other addresses (so Builder content never leaks onto other agents)", () => {
    expect(
      isBuilderToken("0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07"),
    ).toBe(false);
  });

  it("is false for empty/undefined input", () => {
    expect(isBuilderToken(undefined)).toBe(false);
    expect(isBuilderToken(null)).toBe(false);
    expect(isBuilderToken("")).toBe(false);
  });
});
