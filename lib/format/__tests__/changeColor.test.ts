import { describe, it, expect } from "vitest";
import { changeColorClass } from "../changeColor";

describe("changeColorClass", () => {
  it("returns text-destructive for a negative change", () => {
    expect(changeColorClass(-5)).toBe("text-destructive");
    expect(changeColorClass(-0.01)).toBe("text-destructive");
  });

  it("returns text-muted-foreground for exactly zero (the bug: a flat 0% must not look positive)", () => {
    expect(changeColorClass(0)).toBe("text-muted-foreground");
  });

  it("returns text-success for a positive change", () => {
    expect(changeColorClass(5)).toBe("text-success");
    expect(changeColorClass(0.01)).toBe("text-success");
  });

  it("treats NaN as neutral (guard against non-numeric input)", () => {
    expect(changeColorClass(NaN)).toBe("text-muted-foreground");
  });
});
