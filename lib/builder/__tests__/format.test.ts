import { describe, it, expect } from "vitest";
import { fmtUsd } from "../format";

describe("fmtUsd", () => {
  it("renders an em-dash for unavailable values (null/undefined/NaN)", () => {
    expect(fmtUsd(null)).toBe("—");
    expect(fmtUsd(undefined)).toBe("—");
    expect(fmtUsd(NaN)).toBe("—");
  });

  it("renders a real zero as $0 (not em-dash, not $0.00)", () => {
    expect(fmtUsd(0)).toBe("$0");
  });

  it("compacts thousands and millions", () => {
    expect(fmtUsd(1234)).toBe("$1.23k");
    expect(fmtUsd(1_500_000)).toBe("$1.50M");
  });

  it("shows small amounts with cents", () => {
    expect(fmtUsd(5)).toBe("$5.00");
  });
});
