import { describe, expect, it } from "vitest";
import {
  buildHomeEconomyProof,
  formatCompactUsd,
} from "@/lib/home/economyProof";

describe("formatCompactUsd", () => {
  it("formats unavailable or empty revenue as zero", () => {
    expect(formatCompactUsd(0)).toBe("$0");
    expect(formatCompactUsd(Number.NaN)).toBe("$0");
  });

  it("formats platform revenue for homepage scanning", () => {
    expect(formatCompactUsd(999)).toBe("$999");
    expect(formatCompactUsd(12_345)).toBe("$12.3k");
    expect(formatCompactUsd(1_234_567)).toBe("$1.23M");
  });
});

describe("buildHomeEconomyProof", () => {
  it("builds the four public economy metrics without negative counts", () => {
    const metrics = buildHomeEconomyProof({
      platformRevenueUsd: 12_500,
      earningTokenCount: 3,
      shippedAppCount: 7,
      buybackAgentCount: -1,
    });

    expect(metrics.map((m) => m.id)).toEqual([
      "revenue",
      "earningTokens",
      "shippedApps",
      "buybacks",
    ]);
    expect(metrics.find((m) => m.id === "revenue")?.value).toBe("$12.5k");
    expect(metrics.find((m) => m.id === "buybacks")?.value).toBe("0");
  });
});
