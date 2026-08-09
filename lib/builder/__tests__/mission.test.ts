import { describe, it, expect } from "vitest";
import {
  BUILDER_MISSION,
  nextMilestone,
  upcomingMilestone,
  latestCompletedMilestone,
  canShowLaunchAction,
  type BuilderMission,
  type MilestoneStatus,
} from "../mission";

describe("BUILDER_MISSION", () => {
  it("lists the five milestones in order, first complete", () => {
    expect(BUILDER_MISSION.milestones.map((m) => m.label)).toEqual([
      "Launcher created",
      "Acquire first paying customer",
      "Deploy first launchpad",
      "Launch first downstream token",
      "Generate first downstream trade",
    ]);
    expect(BUILDER_MISSION.milestones[0].status).toBe("complete");
  });

  it("marks all five milestones complete (CLM launched + traded through Clarity)", () => {
    const completed = BUILDER_MISSION.milestones.filter(
      (m) => m.status === "complete",
    );
    expect(completed.map((m) => m.id)).toEqual([
      "launcher-created",
      "first-customer",
      "first-launchpad",
      "first-token",
      "first-trade",
    ]);
  });

  it("keeps the launch token unset (owner choice: downstream token not featured), action hidden", () => {
    expect(BUILDER_MISSION.launchToken).toBeFalsy();
    expect(canShowLaunchAction(BUILDER_MISSION)).toBe(false);
  });
});

describe("nextMilestone / latestCompletedMilestone", () => {
  it("next/upcoming are null when the mission is fully complete", () => {
    expect(nextMilestone(BUILDER_MISSION)).toBeNull();
    expect(upcomingMilestone(BUILDER_MISSION)).toBeNull();
  });

  it("latest = last complete milestone", () => {
    expect(latestCompletedMilestone(BUILDER_MISSION)?.label).toBe(
      "Generate first downstream trade",
    );
  });

  it("upcoming = first PENDING milestone, distinct from the in-progress 'next'", () => {
    // nextMilestone returns the in-progress one (current stage); upcoming must
    // be the one after it, so "Current stage" and "Next" never show the same label.
    const m: BuilderMission = {
      ...BUILDER_MISSION,
      milestones: BUILDER_MISSION.milestones.map((x, i) => ({
        ...x,
        status: (i < 3 ? "complete" : i === 3 ? "in_progress" : "pending") as MilestoneStatus,
      })),
    };
    expect(nextMilestone(m)?.label).toBe("Launch first downstream token");
    expect(upcomingMilestone(m)?.label).toBe("Generate first downstream trade");
    expect(upcomingMilestone(m)?.label).not.toBe(nextMilestone(m)?.label);
  });

  it("handles an all-pending mission (nothing complete)", () => {
    const m: BuilderMission = {
      ...BUILDER_MISSION,
      milestones: BUILDER_MISSION.milestones.map((x) => ({
        ...x,
        status: "pending" as const,
      })),
    };
    expect(latestCompletedMilestone(m)).toBeNull();
    expect(nextMilestone(m)?.id).toBe("launcher-created");
  });

  it("enables the LAUNCH action only when a launch token is configured", () => {
    expect(
      canShowLaunchAction({
        ...BUILDER_MISSION,
        launchToken: { symbol: "LAUNCH", address: "0xabc", url: "https://example.com/coin/0xabc" },
      }),
    ).toBe(true);
  });
});
