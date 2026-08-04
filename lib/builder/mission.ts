/**
 * Builder's current mission (Builder → Launcher). These milestone statuses are
 * OWNER-DECLARED first-party roadmap facts, not data-derived — there is no
 * milestone data source in the schema (see docs/builder-narrative-ia.md,
 * "missing backend fields"). Complete: Launcher is a real first-party product;
 * it has paying customers and has deployed launchpads (Clarity, Revolt — bought
 * via the live $10 x402 flow). In progress: the first downstream token launched
 * THROUGH one of those launchpads.
 *
 * `launchToken` gates the "View LAUNCH" action. It is null until a real LAUNCH
 * token exists (no LAUNCH row / no agent->child link today), so no dead link is
 * ever rendered.
 */
export type MilestoneStatus = "complete" | "in_progress" | "pending";

export interface Milestone {
  id: string;
  label: string;
  status: MilestoneStatus;
}

export interface BuilderMission {
  title: string;
  description: string;
  milestones: Milestone[];
  launchToken?: { symbol: string; address: string } | null;
}

export const BUILDER_MISSION: BuilderMission = {
  title: "Builder created Launcher",
  description:
    "Launcher is an autonomous service that launches branded launchpads for ecosystems, communities, and teams.",
  milestones: [
    { id: "launcher-created", label: "Launcher created", status: "complete" },
    {
      id: "first-customer",
      label: "Acquire first paying customer",
      status: "complete",
    },
    { id: "first-launchpad", label: "Deploy first launchpad", status: "complete" },
    {
      id: "first-token",
      label: "Launch first downstream token",
      status: "in_progress",
    },
    {
      id: "first-trade",
      label: "Generate first downstream trade",
      status: "pending",
    },
  ],
  launchToken: null,
};

export function nextMilestone(m: BuilderMission): Milestone | null {
  return m.milestones.find((x) => x.status !== "complete") ?? null;
}

export function latestCompletedMilestone(m: BuilderMission): Milestone | null {
  const done = m.milestones.filter((x) => x.status === "complete");
  return done.length ? done[done.length - 1] : null;
}

export function canShowLaunchAction(m: BuilderMission): boolean {
  return !!m.launchToken?.address;
}

/**
 * The milestone AFTER the current in-progress one — i.e. the first "pending"
 * milestone. `nextMilestone` returns the in-progress milestone (the current
 * stage), so the "Next" line must use this to avoid showing the current stage
 * twice.
 */
export function upcomingMilestone(m: BuilderMission): Milestone | null {
  return m.milestones.find((x) => x.status === "pending") ?? null;
}
