import { describe, expect, it } from "vitest";
import {
  buildLaunchQualityChecklist,
  countLaunchQualityWins,
} from "@/lib/create/launchQuality";

describe("buildLaunchQualityChecklist", () => {
  it("marks a launch as stronger when proof signals are present", () => {
    const items = buildLaunchQualityChecklist({
      appName: "Research Agent",
      appIdea:
        "An agent that tracks crypto launches, summarizes traction, and turns revenue updates into investor-ready posts.",
      appIconUrl: "ipfs://icon",
      hasSocialAccount: true,
      buybackEnabled: true,
      buybackPercent: 20,
      vaultEnabled: false,
      vaultPercentage: 0,
    });

    expect(countLaunchQualityWins(items)).toBe(5);
  });

  it("keeps weak or missing launch signals as non-blocking todos", () => {
    const items = buildLaunchQualityChecklist({
      appName: "AI",
      appIdea: "Does stuff",
      appIconUrl: "",
      hasSocialAccount: false,
      buybackEnabled: false,
      buybackPercent: 0,
      vaultEnabled: false,
      vaultPercentage: 0,
    });

    expect(items.map((item) => item.done)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("counts vesting as an economics signal even without buybacks", () => {
    const items = buildLaunchQualityChecklist({
      appName: "Ops Copilot",
      appIdea:
        "A practical launch ops assistant that handles support, payment links, and customer status updates for teams.",
      appIconUrl: "/icon.png",
      hasSocialAccount: true,
      buybackEnabled: false,
      buybackPercent: 0,
      vaultEnabled: true,
      vaultPercentage: 15,
    });

    expect(items.find((item) => item.id === "economics")?.done).toBe(true);
  });
});
