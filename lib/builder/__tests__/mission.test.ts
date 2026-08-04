import { describe, it, expect } from "vitest";
import {
  BUILDER_MISSION,
  nextMilestone,
  upcomingMilestone,
  latestCompletedMilestone,
  canShowLaunchAction,
  type BuilderMission,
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

  it("marks launcher-created, first-customer and first-launchpad complete", () => {
    const completed = BUILDER_MISSION.milestones.filter(
      (m) => m.status === "complete",
    );
    expect(completed.map((m) => m.id)).toEqual([
      "launcher-created",
      "first-customer",
      "first-launchpad",
    ]);
  });

  it("has no launch token configured, so the LAUNCH action is hidden (no dead link)", () => {
    expect(BUILDER_MISSION.launchToken).toBeFalsy();
    expect(canShowLaunchAction(BUILDER_MISSION)).toBe(false);
  });
});

describe("nextMilestone / latestCompletedMilestone", () => {
  it("next = first non-complete milestone", () => {
    expect(nextMilestone(BUILDER_MISSION)?.label).toBe(
      "Launch first downstream token",
    );
  });

  it("latest = last complete milestone", () => {
    expect(latestCompletedMilestone(BUILDER_MISSION)?.label).toBe(
      "Deploy first launchpad",
    );
  });

  it("upcoming = first PENDING milestone, distinct from the in-progress 'next'", () => {
    // nextMilestone returns the in-progress one (current stage); upcoming must
    // be the one after it, so "Current stage" and "Next" never show the same label.
    expect(nextMilestone(BUILDER_MISSION)?.label).toBe(
      "Launch first downstream token",
    );
    expect(upcomingMilestone(BUILDER_MISSION)?.label).toBe(
      "Generate first downstream trade",
    );
    expect(upcomingMilestone(BUILDER_MISSION)?.label).not.toBe(
      nextMilestone(BUILDER_MISSION)?.label,
    );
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
        launchToken: { symbol: "LAUNCH", address: "0xabc" },
      }),
    ).toBe(true);
  });
});
