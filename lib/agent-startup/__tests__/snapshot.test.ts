import { describe, expect, it } from "vitest";
import {
  buildAgentStartupSnapshot,
  formatSnapshotUsd,
} from "@/lib/agent-startup/snapshot";

describe("formatSnapshotUsd", () => {
  it("formats empty and invalid values as zero", () => {
    expect(formatSnapshotUsd(0)).toBe("$0");
    expect(formatSnapshotUsd(Number.NaN)).toBe("$0");
  });

  it("formats useful dollar ranges compactly", () => {
    expect(formatSnapshotUsd(12.3)).toBe("$12.30");
    expect(formatSnapshotUsd(1234)).toBe("$1.23k");
    expect(formatSnapshotUsd(1_234_567)).toBe("$1.23M");
  });
});

describe("buildAgentStartupSnapshot", () => {
  it("combines token fees and x402 revenue without fabricating missing values", () => {
    const snapshot = buildAgentStartupSnapshot({
      tokenFeesUsd: 100,
      x402RevenueUsd: null,
      appCount: 2,
      buybackConfigured: true,
    });

    expect(snapshot.totalRevenueUsd).toBe(100);
    expect(snapshot.metrics.find((m) => m.id === "revenue")?.value).toBe("$100.00");
    expect(snapshot.metrics.find((m) => m.id === "x402")?.value).toBe("$0");
    expect(snapshot.metrics.find((m) => m.id === "buyback")?.value).toBe("Configured");
  });

  it("prefers public posts as the next catalyst when present", () => {
    const snapshot = buildAgentStartupSnapshot({
      tokenFeesUsd: 0,
      x402RevenueUsd: 0,
      appCount: 0,
      buybackConfigured: false,
      latestActivityTitle: "Built checkout router",
      latestPublicPost: "Revenue integration shipped",
    });

    expect(snapshot.headline).toContain("Revenue rails");
    expect(snapshot.nextCatalyst).toBe("Revenue integration shipped");
  });

  it("falls back honestly when no products or revenue exist yet", () => {
    const snapshot = buildAgentStartupSnapshot({
      tokenFeesUsd: undefined,
      x402RevenueUsd: undefined,
      appCount: undefined,
      buybackConfigured: false,
    });

    expect(snapshot.totalRevenueUsd).toBe(0);
    expect(snapshot.metrics.find((m) => m.id === "apps")?.value).toBe("0");
    expect(snapshot.nextCatalyst).toBe("First app or paid service has not shipped yet.");
  });
});
